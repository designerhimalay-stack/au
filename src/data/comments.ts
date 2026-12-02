// Comments on one blog post, read from the admin's Postgres database on request (the same
// database the CMS writes to). Server-side only.
//
// Public reads get the author's name, the text and the time and nothing else: the email stays in
// the database for the admin. With no DATABASE_URL, or if the database cannot be reached, a page
// simply shows no comments and still offers the form.
//
// The pool is the one src/data/cms-live.ts already keeps on globalThis, so the site uses a single
// pool per process.
import { REGION } from "@/brand/regions";

export type PublicComment = {
  id: number;
  name: string;
  body: string;
  /** ISO timestamp. */
  createdAt: string;
};

type PgModule = typeof import("pg");
type PgPool = InstanceType<PgModule["default"]["Pool"]>;

const g = globalThis as { __aptaLivePool?: PgPool };

const pool = async (url: string): Promise<PgPool> => {
  if (g.__aptaLivePool) return g.__aptaLivePool;
  const { default: pg } = await import("pg");
  let local = false;
  try {
    const host = new URL(url).hostname;
    local = host === "localhost" || host === "127.0.0.1";
  } catch {
    /* an unparsable URL fails on connect below */
  }
  g.__aptaLivePool = new pg.Pool({
    connectionString: url,
    max: 4,
    connectionTimeoutMillis: 4000,
    ssl: local || process.env.DATABASE_SSL === "0" ? undefined : { rejectUnauthorized: false },
  });
  return g.__aptaLivePool;
};

type CommentRow = { id: string; author_name: string; body: string; created_at: Date };

const toPublic = (row: CommentRow): PublicComment => ({
  id: Number(row.id),
  name: row.author_name,
  body: row.body,
  createdAt: row.created_at.toISOString(),
});

/** One post's visible thread, oldest first. Empty when the database is not reachable. */
export async function listComments(slug: string, region: string = REGION.id): Promise<PublicComment[]> {
  const url = process.env.DATABASE_URL;
  if (!url) return [];
  try {
    const { rows } = await (await pool(url)).query<CommentRow>(
      `SELECT id, author_name, body, created_at
         FROM comments
        WHERE region = $1 AND slug = $2 AND hidden = false
        ORDER BY created_at ASC, id ASC`,
      [region, slug],
    );
    return rows.map(toPublic);
  } catch (error) {
    console.error("Could not read comments from the database:", error instanceof Error ? error.message : error);
    return [];
  }
}

/** Stores a comment and returns it as a public page would show it. */
export async function insertComment(
  input: { slug: string; name: string; email: string; body: string },
  region: string = REGION.id,
): Promise<PublicComment> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const { rows } = await (await pool(url)).query<CommentRow>(
    `INSERT INTO comments (region, slug, author_name, author_email, body)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, author_name, body, created_at`,
    [region, input.slug, input.name, input.email, input.body],
  );
  return toPublic(rows[0]);
}
