import { randomBytes } from "node:crypto";
import pg from "pg";
import { hashPassword, newToken } from "@/cms/auth";
import { cmsEnv } from "@/cms/env";
import { applyMigrations } from "@/cms/migrate";
import { cleanRegions, REGION_IDS, type RegionId } from "@/cms/regions";
import { slugifyTitle } from "@/cms/text";

/* Postgres holds the admin: users (with the photo, name and bio used on blog bylines),
   sessions, uploaded media, and the blog, white paper and event records. Every entry is
   mapped to one or more regions (entry_regions); editors and API keys can be limited to
   regions. Schema changes live in src/cms/migrations/ and run through applyMigrations.
   Connect with DATABASE_URL. Local databases skip SSL; hosted ones (Railway) use it
   unless DATABASE_SSL=0. */

export type Role = "admin" | "contributor";
export type Kind = "blog" | "whitepaper" | "event";
export type Status = "draft" | "published" | "deactivated";

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  role: Role;
  first_name: string;
  last_name: string;
  bio: string;
  image_id: number | null;
  created_at: Date;
  updated_at: Date;
  /** Regions a contributor may manage. Admins may manage all of them regardless. */
  regions: RegionId[];
}

export interface TopicRow {
  id: number;
  name: string;
  slug: string;
  entry_count?: number;
}

export interface EntryRow {
  id: number;
  kind: Kind;
  slug: string;
  title: string;
  status: Status;
  summary: string;
  category: string;
  topic_id: number | null;
  author_id: number | null;
  cover_id: number | null;
  file_id: number | null;
  file_name: string | null;
  body: Record<string, unknown>;
  published_at: Date;
  updated_at: Date;
  seo_title: string;
  seo_description: string;
  seo_keywords: string;
  canonical_url: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  bio: string | null;
  author_image_id: number | null;
  /** The regions this entry is published to. */
  regions: RegionId[];
}

export interface MediaRow {
  id: number;
  mime: string;
  name: string;
  storage_key: string | null;
  /** Legacy BYTEA; cleared once the file is on object storage. */
  bytes: Buffer | null;
}

export interface EntryInput {
  kind: Kind;
  slug: string;
  title: string;
  status: Status;
  summary: string;
  category: string;
  topicId?: number | null;
  authorId: number | null;
  coverId: number | null;
  fileId?: number | null;
  body: Record<string, unknown>;
  publishedAt: string;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  canonicalUrl?: string;
  regions: RegionId[];
}

export interface UserInput {
  email: string;
  passwordHash?: string;
  role: Role;
  firstName: string;
  lastName: string;
  bio: string;
  imageId: number | null;
  regions: RegionId[];
}

export interface RegionStateRow {
  region: RegionId;
  dirty: boolean;
  dirty_since: Date | null;
  built_at: Date | null;
}

export type BuildStatus = "queued" | "running" | "done" | "failed";

export interface BuildRow {
  id: number;
  regions: RegionId[];
  status: BuildStatus;
  requested_by: number | null;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
  log: string;
}

/** Thrown when a slug is already used by another entry in one of the chosen regions. */
export class SlugTakenError extends Error {
  regions: RegionId[];
  constructor(regions: RegionId[]) {
    super("That page name is already used in one of the selected regions.");
    this.regions = regions;
  }
}

const localHost = (url: string): boolean => {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
};

let pool: pg.Pool | null = null;
let ready: Promise<void> | null = null;

export const databaseUrl = (): string | undefined => cmsEnv("DATABASE_URL");

export const getPool = (): pg.Pool => {
  const url = databaseUrl();
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!pool) {
    pool = new pg.Pool({
      connectionString: url,
      max: 10,
      ssl: localHost(url) || cmsEnv("DATABASE_SSL") === "0" ? undefined : { rejectUnauthorized: false },
    });
  }
  return pool;
};

const q = async <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
  const result = await getPool().query(sql, params);
  return result.rows as T[];
};

const tx = async <T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const displayName = (user: { first_name: string; last_name: string; email?: string | null }): string => {
  const name = `${user.first_name} ${user.last_name}`.trim();
  return name || user.email || "AptaCloud";
};

const regionList = (value: unknown): RegionId[] => cleanRegions(Array.isArray(value) ? value : []);

/* ── Schema, first admin ── */

export const ensureDb = async (): Promise<void> => {
  if (!ready) ready = migrateAndSeed().catch((error: unknown) => {
    ready = null;
    throw error;
  });
  return ready;
};

const migrateAndSeed = async (): Promise<void> => {
  await applyMigrations(getPool());
  const users = await q<{ n: number }>("SELECT count(*)::int AS n FROM users");
  if ((users[0]?.n ?? 0) === 0) await seedAdmin();
  /* A build that was running when the server stopped will never finish. */
  await q(
    `UPDATE site_builds SET status = 'failed', finished_at = now(),
            log = log || E'\\nInterrupted: the server restarted during this build.'
     WHERE status IN ('queued', 'running')`,
  );
};

const seedAdmin = async (): Promise<void> => {
  const email = (cmsEnv("CMS_ADMIN_EMAIL") || "admin@localhost").trim().toLowerCase();
  const fromEnv = Boolean(cmsEnv("CMS_ADMIN_PASSWORD"));
  const password = cmsEnv("CMS_ADMIN_PASSWORD") || randomPassword();
  await q(
    `INSERT INTO users (email, password_hash, role, first_name, last_name, bio)
     VALUES ($1, $2, 'admin', 'Admin', 'User', '')`,
    [email, hashPassword(password)],
  );
  if (!fromEnv) {
    console.log(`CMS admin created. Email: ${email}  Password: ${password}`);
  }
};

const randomPassword = (): string => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return Array.from(randomBytes(16), (byte) => alphabet[byte % alphabet.length]).join("");
};

/* ── Users ── */

const USER_SELECT = `
  SELECT u.*,
         COALESCE((SELECT array_agg(ur.region ORDER BY ur.region) FROM user_regions ur WHERE ur.user_id = u.id), '{}') AS regions
  FROM users u
`;

const withRegions = (row: UserRow | undefined): UserRow | undefined =>
  row ? { ...row, regions: regionList(row.regions) } : undefined;

export const userById = async (id: number): Promise<UserRow | undefined> =>
  withRegions((await q<UserRow>(`${USER_SELECT} WHERE u.id = $1`, [id]))[0]);

export const userByEmail = async (email: string): Promise<UserRow | undefined> =>
  withRegions((await q<UserRow>(`${USER_SELECT} WHERE u.email = $1`, [email.trim().toLowerCase()]))[0]);

export const listUsers = async (): Promise<UserRow[]> =>
  (await q<UserRow>(`${USER_SELECT} ORDER BY u.first_name, u.last_name, u.email`)).map((row) => withRegions(row)!);

export const countAdmins = async (): Promise<number> =>
  (await q<{ n: number }>("SELECT count(*)::int AS n FROM users WHERE role = 'admin'"))[0]?.n ?? 0;

const setUserRegions = async (client: pg.PoolClient, userId: number, role: Role, regions: RegionId[]): Promise<void> => {
  await client.query("DELETE FROM user_regions WHERE user_id = $1", [userId]);
  /* Admins reach every region, so only contributors store a list. */
  if (role === "admin" || !regions.length) return;
  await client.query(
    "INSERT INTO user_regions (user_id, region) SELECT $1, r FROM unnest($2::text[]) AS r",
    [userId, regions],
  );
};

export const insertUser = async (input: UserInput & { passwordHash: string }): Promise<number> =>
  tx(async (client) => {
    const rows = await client.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, role, first_name, last_name, bio, image_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [input.email.trim().toLowerCase(), input.passwordHash, input.role, input.firstName, input.lastName, input.bio, input.imageId],
    );
    const id = rows.rows[0].id;
    await setUserRegions(client, id, input.role, input.regions);
    return id;
  });

export const updateUser = async (id: number, input: UserInput): Promise<void> => {
  await tx(async (client) => {
    if (input.passwordHash) {
      await client.query(
        `UPDATE users
         SET email = $2, password_hash = $3, role = $4, first_name = $5, last_name = $6,
             bio = $7, image_id = $8, updated_at = now()
         WHERE id = $1`,
        [id, input.email.trim().toLowerCase(), input.passwordHash, input.role, input.firstName, input.lastName, input.bio, input.imageId],
      );
    } else {
      await client.query(
        `UPDATE users
         SET email = $2, role = $3, first_name = $4, last_name = $5, bio = $6, image_id = $7, updated_at = now()
         WHERE id = $1`,
        [id, input.email.trim().toLowerCase(), input.role, input.firstName, input.lastName, input.bio, input.imageId],
      );
    }
    await setUserRegions(client, id, input.role, input.regions);
    /* Bylines show the author's name, photo and bio. */
    await markAuthorRegionsDirty(client, id);
  });
};

/** A profile edit by the person themselves: no role or region changes. */
export const updateOwnProfile = async (
  id: number,
  input: Pick<UserInput, "email" | "firstName" | "lastName" | "bio" | "imageId" | "passwordHash">,
): Promise<void> => {
  await tx(async (client) => {
    if (input.passwordHash) {
      await client.query(
        `UPDATE users
         SET email = $2, password_hash = $3, first_name = $4, last_name = $5, bio = $6, image_id = $7, updated_at = now()
         WHERE id = $1`,
        [id, input.email.trim().toLowerCase(), input.passwordHash, input.firstName, input.lastName, input.bio, input.imageId],
      );
    } else {
      await client.query(
        `UPDATE users
         SET email = $2, first_name = $3, last_name = $4, bio = $5, image_id = $6, updated_at = now()
         WHERE id = $1`,
        [id, input.email.trim().toLowerCase(), input.firstName, input.lastName, input.bio, input.imageId],
      );
    }
    await markAuthorRegionsDirty(client, id);
  });
};

export const deleteUser = async (id: number): Promise<void> => {
  await tx(async (client) => {
    await markAuthorRegionsDirty(client, id);
    await client.query("DELETE FROM users WHERE id = $1", [id]);
  });
};

/* ── Sessions ── */

export const createSession = async (userId: number): Promise<string> => {
  const token = newToken();
  await q(
    "INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, now() + interval '14 days')",
    [token, userId],
  );
  return token;
};

export const userForToken = async (token: string): Promise<UserRow | undefined> => {
  const rows = await q<UserRow>(
    `SELECT u.*,
            COALESCE((SELECT array_agg(ur.region ORDER BY ur.region) FROM user_regions ur WHERE ur.user_id = u.id), '{}') AS regions
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > now()`,
    [token],
  );
  return withRegions(rows[0]);
};

export const deleteSession = async (token: string): Promise<void> => {
  await q("DELETE FROM sessions WHERE token = $1", [token]);
};

/* ── Media ── */

export const saveMedia = async (bytes: Buffer, mime: string, name = ""): Promise<number> => {
  const { deleteMediaObject, mediaObjectKey, putMediaObject } = await import("@/cms/storage");
  const rows = await q<{ id: number }>(
    "INSERT INTO media (mime, name, bytes, storage_key) VALUES ($1, $2, NULL, NULL) RETURNING id",
    [mime, name],
  );
  const id = rows[0].id;
  const key = mediaObjectKey(id, name);
  try {
    await putMediaObject(key, bytes, mime);
    await q("UPDATE media SET storage_key = $2 WHERE id = $1", [id, key]);
  } catch (error) {
    await q("DELETE FROM media WHERE id = $1", [id]);
    try {
      await deleteMediaObject(key);
    } catch {
      /* ignore */
    }
    throw error;
  }
  return id;
};

export const getMedia = async (id: number): Promise<MediaRow | undefined> =>
  (await q<MediaRow>("SELECT id, mime, name, storage_key, bytes FROM media WHERE id = $1", [id]))[0];

/* Profile photos are public. Covers, paper files, and images embedded in a
   published article body are public; draft assets stay private. */
export const mediaIsPublic = async (id: number): Promise<boolean> => {
  const rows = await q<{ ok: number }>(
    `SELECT 1 AS ok FROM media m
     WHERE m.id = $1
       AND (
         EXISTS (SELECT 1 FROM users WHERE image_id = m.id)
         OR EXISTS (SELECT 1 FROM entries WHERE status = 'published' AND (cover_id = m.id OR file_id = m.id))
         OR EXISTS (
           SELECT 1 FROM entries e
           WHERE e.status = 'published'
             AND e.body::text LIKE '%/media/' || m.id::text || '%'
         )
       )`,
    [id],
  );
  return rows.length > 0;
};

export const releaseMedia = async (id: number | null): Promise<void> => {
  if (!id) return;
  const row = await getMedia(id);
  if (!row) return;
  const removed = await q<{ id: number }>(
    `DELETE FROM media
     WHERE id = $1
       AND NOT EXISTS (SELECT 1 FROM users WHERE image_id = $1)
       AND NOT EXISTS (SELECT 1 FROM entries WHERE cover_id = $1 OR file_id = $1)
       AND NOT EXISTS (
         SELECT 1 FROM entries e
         WHERE e.body::text LIKE '%/media/' || $1::text || '%'
       )
     RETURNING id`,
    [id],
  );
  if (removed[0]?.id && row.storage_key) {
    const { deleteMediaObject } = await import("@/cms/storage");
    await deleteMediaObject(row.storage_key);
  }
};

/* ── Entries ── */

const ENTRY_SELECT = `
  SELECT e.id, e.kind, e.slug, e.title, e.status, e.summary, e.category, e.topic_id,
         e.author_id, e.cover_id, e.file_id, e.body, e.published_at, e.updated_at,
         e.seo_title, e.seo_description, e.seo_keywords, e.canonical_url,
         u.first_name, u.last_name, u.email, u.bio, u.image_id AS author_image_id,
         f.name AS file_name,
         COALESCE((SELECT array_agg(er.region ORDER BY er.region) FROM entry_regions er WHERE er.entry_id = e.id), '{}') AS regions
  FROM entries e
  LEFT JOIN users u ON u.id = e.author_id
  LEFT JOIN media f ON f.id = e.file_id
`;

const entryRow = (row: EntryRow): EntryRow => ({ ...row, regions: regionList(row.regions) });

/** SQL that keeps only entries mapped to at least one of the regions in parameter `$n`. */
const inRegions = (n: number): string =>
  `EXISTS (SELECT 1 FROM entry_regions er WHERE er.entry_id = e.id AND er.region = ANY($${n}::text[]))`;

/** `scope` null means every region. */
export const listEntries = async (kind: Kind, scope: RegionId[] | null = null): Promise<EntryRow[]> => {
  const rows = scope
    ? await q<EntryRow>(
        `${ENTRY_SELECT} WHERE e.kind = $1 AND ${inRegions(2)} ORDER BY e.updated_at DESC, e.id DESC`,
        [kind, scope],
      )
    : await q<EntryRow>(`${ENTRY_SELECT} WHERE e.kind = $1 ORDER BY e.updated_at DESC, e.id DESC`, [kind]);
  return rows.map(entryRow);
};

export const publishedEntries = async (kind: Kind, region: RegionId): Promise<EntryRow[]> =>
  (
    await q<EntryRow>(
      `${ENTRY_SELECT} WHERE e.kind = $1 AND e.status = 'published' AND ${inRegions(2)}
       ORDER BY e.published_at DESC, e.id DESC`,
      [kind, [region]],
    )
  ).map(entryRow);

export const entryById = async (id: number): Promise<EntryRow | undefined> => {
  const row = (await q<EntryRow>(`${ENTRY_SELECT} WHERE e.id = $1`, [id]))[0];
  return row ? entryRow(row) : undefined;
};

/** Looks an entry up by slug, optionally within one region (slugs are unique per region). */
export const entryBySlug = async (kind: Kind, slug: string, region?: RegionId): Promise<EntryRow | undefined> => {
  const rows = region
    ? await q<EntryRow>(`${ENTRY_SELECT} WHERE e.kind = $1 AND e.slug = $2 AND ${inRegions(3)}`, [kind, slug, [region]])
    : await q<EntryRow>(`${ENTRY_SELECT} WHERE e.kind = $1 AND e.slug = $2 ORDER BY e.id`, [kind, slug]);
  return rows[0] ? entryRow(rows[0]) : undefined;
};

/** The regions among `regions` where another entry already uses this slug. */
export const slugConflicts = async (
  kind: Kind,
  slug: string,
  regions: RegionId[],
  exceptId: number | null,
): Promise<RegionId[]> => {
  if (!regions.length) return [];
  const rows = await q<{ region: string }>(
    `SELECT region FROM entry_regions
     WHERE kind = $1 AND slug = $2 AND region = ANY($3::text[]) AND entry_id IS DISTINCT FROM $4
     ORDER BY region`,
    [kind, slug, regions, exceptId],
  );
  return regionList(rows.map((row) => row.region));
};

const markDirty = async (client: pg.PoolClient, regions: RegionId[]): Promise<void> => {
  if (!regions.length) return;
  await client.query(
    `UPDATE region_state SET dirty = true, dirty_since = COALESCE(dirty_since, now()) WHERE region = ANY($1::text[])`,
    [regions],
  );
};

const markAuthorRegionsDirty = async (client: pg.PoolClient, userId: number): Promise<void> => {
  await client.query(
    `UPDATE region_state SET dirty = true, dirty_since = COALESCE(dirty_since, now())
     WHERE region IN (
       SELECT er.region FROM entries e JOIN entry_regions er ON er.entry_id = e.id
       WHERE e.author_id = $1 AND e.status = 'published'
     )`,
    [userId],
  );
};

const union = (...lists: RegionId[][]): RegionId[] => cleanRegions(lists.flat());

/** Creates or updates an entry and its region mapping in one transaction. */
export const saveEntry = async (id: number | null, input: EntryInput): Promise<number> => {
  if (!input.regions.length) throw new Error("An entry needs at least one region.");
  try {
    return await tx(async (client) => {
      let prevStatus: Status | null = null;
      let prevRegions: RegionId[] = [];
      let entryId = id;
      const values = [
        input.slug, input.title, input.status, input.summary, input.category, input.topicId ?? null,
        input.authorId, input.coverId, input.fileId ?? null, JSON.stringify(input.body), input.publishedAt,
        input.seoTitle ?? "", input.seoDescription ?? "", input.seoKeywords ?? "", input.canonicalUrl ?? "",
      ];
      if (entryId) {
        const prev = await client.query<{ status: Status; regions: string[] | null }>(
          `SELECT e.status, (SELECT array_agg(region) FROM entry_regions WHERE entry_id = e.id) AS regions
           FROM entries e WHERE e.id = $1 FOR UPDATE`,
          [entryId],
        );
        prevStatus = prev.rows[0]?.status ?? null;
        prevRegions = regionList(prev.rows[0]?.regions);
        await client.query(
          `UPDATE entries
           SET slug = $2, title = $3, status = $4, summary = $5, category = $6, topic_id = $7,
               author_id = $8, cover_id = $9, file_id = $10, body = $11::jsonb, published_at = $12, updated_at = now(),
               seo_title = $13, seo_description = $14, seo_keywords = $15, canonical_url = $16
           WHERE id = $1`,
          [entryId, ...values],
        );
        await client.query("DELETE FROM entry_regions WHERE entry_id = $1", [entryId]);
      } else {
        const inserted = await client.query<{ id: number }>(
          `INSERT INTO entries
             (kind, slug, title, status, summary, category, topic_id, author_id, cover_id, file_id, body, published_at,
              seo_title, seo_description, seo_keywords, canonical_url)
           VALUES ($16, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14, $15)
           RETURNING id`,
          [...values, input.kind],
        );
        entryId = inserted.rows[0].id;
      }
      await client.query(
        `INSERT INTO entry_regions (entry_id, region, kind, slug)
         SELECT $1, r, $2, $3 FROM unnest($4::text[]) AS r`,
        [entryId, input.kind, input.slug, input.regions],
      );
      if (prevStatus === "published" || input.status === "published") {
        await markDirty(client, union(prevRegions, input.regions));
      }
      return entryId;
    });
  } catch (error) {
    if (typeof error === "object" && error && (error as { code?: string }).code === "23505") {
      const conflicts = await slugConflicts(input.kind, input.slug, input.regions, id);
      if (conflicts.length) throw new SlugTakenError(conflicts);
    }
    throw error;
  }
};

/** Ids among `ids` of `kind` the person may act on. With `requireAll`, an entry must lie wholly within `allowed`. */
const actionableIds = async (
  kind: Kind,
  ids: number[],
  allowed: RegionId[] | null,
  requireAll: boolean,
): Promise<number[]> => {
  if (!ids.length) return [];
  if (!allowed) {
    return (await q<{ id: number }>("SELECT id FROM entries WHERE kind = $1 AND id = ANY($2::int[])", [kind, ids])).map((r) => r.id);
  }
  const rows = await q<{ id: number }>(
    requireAll
      ? `SELECT e.id FROM entries e
         WHERE e.kind = $1 AND e.id = ANY($2::int[])
           AND EXISTS (SELECT 1 FROM entry_regions er WHERE er.entry_id = e.id)
           AND NOT EXISTS (SELECT 1 FROM entry_regions er WHERE er.entry_id = e.id AND NOT (er.region = ANY($3::text[])))`
      : `SELECT e.id FROM entries e
         WHERE e.kind = $1 AND e.id = ANY($2::int[]) AND ${inRegions(3)}`,
    [kind, ids, allowed],
  );
  return rows.map((row) => row.id);
};

const publishedRegionsOf = async (client: pg.PoolClient, ids: number[]): Promise<RegionId[]> => {
  const rows = await client.query<{ region: string }>(
    `SELECT DISTINCT er.region FROM entry_regions er JOIN entries e ON e.id = er.entry_id
     WHERE e.id = ANY($1::int[]) AND e.status = 'published'`,
    [ids],
  );
  return regionList(rows.rows.map((row) => row.region));
};

export const setEntriesTopic = async (
  kind: Kind,
  ids: number[],
  topicId: number,
  category: string,
  allowed: RegionId[] | null = null,
): Promise<number> => {
  const ok = await actionableIds(kind, ids, allowed, false);
  if (!ok.length) return 0;
  return tx(async (client) => {
    await markDirty(client, await publishedRegionsOf(client, ok));
    const result = await client.query(
      `UPDATE entries SET topic_id = $2, category = $3, updated_at = now() WHERE id = ANY($1::int[])`,
      [ok, topicId, category],
    );
    return result.rowCount ?? 0;
  });
};

export const setEntriesStatus = async (
  kind: Kind,
  ids: number[],
  status: Status,
  allowed: RegionId[] | null = null,
): Promise<number> => {
  const ok = await actionableIds(kind, ids, allowed, false);
  if (!ok.length) return 0;
  return tx(async (client) => {
    const before = await publishedRegionsOf(client, ok);
    const result = await client.query(
      `UPDATE entries SET status = $2, updated_at = now() WHERE id = ANY($1::int[])`,
      [ok, status],
    );
    const after = status === "published" ? await publishedRegionsOf(client, ok) : [];
    await markDirty(client, union(before, after));
    return result.rowCount ?? 0;
  });
};

/** Deletes entries. Someone limited to some regions may only delete entries that live wholly inside them. */
export const deleteEntries = async (kind: Kind, ids: number[], allowed: RegionId[] | null = null): Promise<number> => {
  const ok = await actionableIds(kind, ids, allowed, true);
  if (!ok.length) return 0;
  const rows = await q<{ id: number; cover_id: number | null; file_id: number | null }>(
    "SELECT id, cover_id, file_id FROM entries WHERE id = ANY($1::int[])",
    [ok],
  );
  await tx(async (client) => {
    await markDirty(client, await publishedRegionsOf(client, ok));
    await client.query("DELETE FROM entries WHERE id = ANY($1::int[])", [ok]);
  });
  for (const row of rows) {
    await releaseMedia(row.cover_id);
    await releaseMedia(row.file_id);
  }
  return rows.length;
};

export const deleteEntry = async (id: number): Promise<void> => {
  const row = await entryById(id);
  if (row) await deleteEntries(row.kind, [id], null);
};

export const countEntries = async (scope: RegionId[] | null = null): Promise<{ kind: Kind; n: number }[]> =>
  scope
    ? q<{ kind: Kind; n: number }>(
        `SELECT e.kind, count(*)::int AS n FROM entries e WHERE ${inRegions(1)} GROUP BY e.kind`,
        [scope],
      )
    : q<{ kind: Kind; n: number }>("SELECT kind, count(*)::int AS n FROM entries GROUP BY kind");

export interface RegionCounts {
  region: RegionId;
  kind: Kind;
  status: Status;
  n: number;
}

/** Entry counts by region, kind and status, for the Regions overview. */
export const countsByRegion = async (): Promise<RegionCounts[]> =>
  q<RegionCounts>(
    `SELECT er.region, e.kind, e.status, count(*)::int AS n
     FROM entry_regions er JOIN entries e ON e.id = er.entry_id
     GROUP BY er.region, e.kind, e.status`,
  );

/** Published entries whose publish date falls in [from, to] (inclusive calendar days, UTC). */
export const publishedInRange = async (
  from: string,
  to: string,
  scope: RegionId[] | null = null,
): Promise<{ kind: Kind; published_at: Date }[]> =>
  q<{ kind: Kind; published_at: Date }>(
    `SELECT e.kind, e.published_at
     FROM entries e
     WHERE e.status = 'published'
       AND e.published_at >= $1::date
       AND e.published_at < ($2::date + interval '1 day')
       ${scope ? `AND ${inRegions(3)}` : ""}
     ORDER BY e.published_at ASC`,
    scope ? [from, to, scope] : [from, to],
  );

/* ── Topics ── */

export const listTopics = async (): Promise<TopicRow[]> =>
  q<TopicRow>(
    `SELECT t.id, t.name, t.slug, count(e.id)::int AS entry_count
     FROM topics t
     LEFT JOIN entries e ON e.topic_id = t.id
     GROUP BY t.id, t.name, t.slug
     ORDER BY t.name`,
  );

export const topicById = async (id: number): Promise<TopicRow | undefined> =>
  (await q<TopicRow>("SELECT id, name, slug FROM topics WHERE id = $1", [id]))[0];

export const topicByName = async (name: string): Promise<TopicRow | undefined> =>
  (await q<TopicRow>("SELECT id, name, slug FROM topics WHERE lower(name) = lower($1)", [name.trim()]))[0];

export const insertTopic = async (name: string): Promise<number> => {
  const trimmed = name.trim();
  let slug = slugifyTitle(trimmed) || "topic";
  const clash = await q<{ id: number }>("SELECT id FROM topics WHERE slug = $1", [slug]);
  if (clash.length) slug = `${slug}-${Date.now().toString(36)}`;
  const rows = await q<{ id: number }>(
    "INSERT INTO topics (name, slug) VALUES ($1, $2) RETURNING id",
    [trimmed, slug],
  );
  return rows[0].id;
};

export const updateTopic = async (id: number, name: string): Promise<void> => {
  const trimmed = name.trim();
  let slug = slugifyTitle(trimmed) || "topic";
  const clash = await q<{ id: number }>("SELECT id FROM topics WHERE slug = $1 AND id IS DISTINCT FROM $2", [slug, id]);
  if (clash.length) slug = `${slug}-${id}`;
  await tx(async (client) => {
    await client.query("UPDATE topics SET name = $2, slug = $3 WHERE id = $1", [id, trimmed, slug]);
    await client.query("UPDATE entries SET category = $2 WHERE topic_id = $1", [id, trimmed]);
    await client.query(
      `UPDATE region_state SET dirty = true, dirty_since = COALESCE(dirty_since, now())
       WHERE region IN (
         SELECT er.region FROM entries e JOIN entry_regions er ON er.entry_id = e.id
         WHERE e.topic_id = $1 AND e.status = 'published'
       )`,
      [id],
    );
  });
};

export const deleteTopic = async (id: number): Promise<{ ok: true } | { error: string }> => {
  const used = await q<{ n: number }>("SELECT count(*)::int AS n FROM entries WHERE topic_id = $1", [id]);
  if ((used[0]?.n ?? 0) > 0) return { error: "That topic is still used by content." };
  await q("DELETE FROM topics WHERE id = $1", [id]);
  return { ok: true };
};

export const resolveTopic = async (
  topicIdRaw: string,
  newName: string,
): Promise<{ topicId: number | null; category: string } | { error: string }> => {
  const name = newName.trim();
  if (name) {
    const existing = await topicByName(name);
    if (existing) return { topicId: existing.id, category: existing.name };
    const id = await insertTopic(name);
    const created = await topicById(id);
    return { topicId: id, category: created?.name ?? name };
  }
  const id = Number(topicIdRaw);
  if (!Number.isInteger(id) || id < 1) return { topicId: null, category: "" };
  const topic = await topicById(id);
  if (!topic) return { error: "Pick a topic from the list." };
  return { topicId: topic.id, category: topic.name };
};

/* ── Publishing state ── */

export const regionStates = async (): Promise<RegionStateRow[]> => {
  const rows = await q<RegionStateRow>("SELECT region, dirty, dirty_since, built_at FROM region_state");
  return REGION_IDS.map(
    (id) => rows.find((row) => row.region === id) ?? { region: id, dirty: false, dirty_since: null, built_at: null },
  );
};

/** A build is starting for these regions: they are clean again, unless someone edits while it runs. */
export const markRegionsBuilding = async (regions: RegionId[]): Promise<void> => {
  await q(
    "UPDATE region_state SET dirty = false, dirty_since = NULL WHERE region = ANY($1::text[])",
    [regions],
  );
};

export const markRegionsBuilt = async (regions: RegionId[]): Promise<void> => {
  await q("UPDATE region_state SET built_at = now() WHERE region = ANY($1::text[])", [regions]);
};

/** A failed build leaves the regions needing a publish. */
export const markRegionsDirtyAgain = async (regions: RegionId[]): Promise<void> => {
  await q(
    "UPDATE region_state SET dirty = true, dirty_since = COALESCE(dirty_since, now()) WHERE region = ANY($1::text[])",
    [regions],
  );
};

export const insertBuild = async (regions: RegionId[], requestedBy: number | null): Promise<number> =>
  (
    await q<{ id: number }>(
      "INSERT INTO site_builds (regions, status, requested_by) VALUES ($1::text[], 'queued', $2) RETURNING id",
      [regions, requestedBy],
    )
  )[0].id;

export const updateBuild = async (
  id: number,
  patch: { status: BuildStatus; log?: string; started?: boolean; finished?: boolean },
): Promise<void> => {
  await q(
    `UPDATE site_builds
     SET status = $2,
         log = COALESCE($3, log),
         started_at = CASE WHEN $4 THEN now() ELSE started_at END,
         finished_at = CASE WHEN $5 THEN now() ELSE finished_at END
     WHERE id = $1`,
    [id, patch.status, patch.log ?? null, Boolean(patch.started), Boolean(patch.finished)],
  );
};

export const recentBuilds = async (limit = 10): Promise<BuildRow[]> =>
  (
    await q<BuildRow>("SELECT * FROM site_builds ORDER BY created_at DESC, id DESC LIMIT $1", [limit])
  ).map((row) => ({ ...row, regions: regionList(row.regions) }));

export const activeBuild = async (): Promise<BuildRow | undefined> =>
  (
    await q<BuildRow>("SELECT * FROM site_builds WHERE status IN ('queued', 'running') ORDER BY id LIMIT 1")
  ).map((row) => ({ ...row, regions: regionList(row.regions) }))[0];
