import { createHash, randomBytes } from "node:crypto";
import { getPool } from "@/cms/db";
import { cleanRegions, REGION_IDS, type RegionId } from "@/cms/regions";

/* Third-party integrations authenticate with a long random key. Only a SHA-256
   hash is stored; the full value is shown once when the key is created.
   A key can be limited to some regions; with none chosen it may use every region. */

export const KEY_PREFIX = "ac_";

export interface ApiKeyRow {
  id: number;
  name: string;
  key_prefix: string;
  key_hash: string;
  active: boolean;
  note: string;
  created_by: number | null;
  last_used_at: Date | null;
  created_at: Date;
  updated_at: Date;
  /** Empty means every region. */
  regions: RegionId[];
}

const q = async <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
  const result = await getPool().query(sql, params);
  return result.rows as T[];
};

const KEY_SELECT = `
  SELECT k.*,
         COALESCE((SELECT array_agg(r.region ORDER BY r.region) FROM api_key_regions r WHERE r.api_key_id = k.id), '{}') AS regions
  FROM api_keys k
`;

const shape = (row: ApiKeyRow | undefined): ApiKeyRow | undefined =>
  row ? { ...row, regions: cleanRegions(Array.isArray(row.regions) ? row.regions : []) } : undefined;

/** The regions a key may use. */
export const keyRegions = (key: Pick<ApiKeyRow, "regions">): RegionId[] =>
  key.regions.length ? key.regions : [...REGION_IDS];

export const hashApiKey = (key: string): string => createHash("sha256").update(key).digest("hex");

export const generateApiKey = (): { key: string; prefix: string; hash: string } => {
  const key = `${KEY_PREFIX}${randomBytes(32).toString("hex")}`;
  return { key, prefix: key.slice(0, 12), hash: hashApiKey(key) };
};

export const listApiKeys = async (): Promise<ApiKeyRow[]> =>
  (await q<ApiKeyRow>(`${KEY_SELECT} ORDER BY k.created_at DESC`)).map((row) => shape(row)!);

export const apiKeyById = async (id: number): Promise<ApiKeyRow | undefined> =>
  shape((await q<ApiKeyRow>(`${KEY_SELECT} WHERE k.id = $1`, [id]))[0]);

export const apiKeyByHash = async (hash: string): Promise<ApiKeyRow | undefined> =>
  shape((await q<ApiKeyRow>(`${KEY_SELECT} WHERE k.key_hash = $1 AND k.active = true`, [hash]))[0]);

const setKeyRegions = async (id: number, regions: RegionId[]): Promise<void> => {
  await q("DELETE FROM api_key_regions WHERE api_key_id = $1", [id]);
  if (!regions.length) return;
  await q("INSERT INTO api_key_regions (api_key_id, region) SELECT $1, r FROM unnest($2::text[]) AS r", [id, regions]);
};

export const insertApiKey = async (input: {
  name: string;
  note: string;
  createdBy: number | null;
  regions: RegionId[];
}): Promise<{ id: number; key: string; prefix: string }> => {
  const generated = generateApiKey();
  const rows = await q<{ id: number }>(
    `INSERT INTO api_keys (name, key_prefix, key_hash, note, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [input.name.trim(), generated.prefix, generated.hash, input.note.trim(), input.createdBy],
  );
  await setKeyRegions(rows[0].id, input.regions);
  return { id: rows[0].id, key: generated.key, prefix: generated.prefix };
};

export const updateApiKey = async (
  id: number,
  input: { name: string; note: string; active: boolean; regions: RegionId[] },
): Promise<void> => {
  await q(
    `UPDATE api_keys
     SET name = $2, note = $3, active = $4, updated_at = now()
     WHERE id = $1`,
    [id, input.name.trim(), input.note.trim(), input.active],
  );
  await setKeyRegions(id, input.regions);
};

export const deleteApiKey = async (id: number): Promise<void> => {
  await q("DELETE FROM api_keys WHERE id = $1", [id]);
};

export const touchApiKey = async (id: number): Promise<void> => {
  await q("UPDATE api_keys SET last_used_at = now() WHERE id = $1", [id]);
};

export const extractApiKey = (request: Request): string | null => {
  const header = request.headers.get("authorization") || "";
  const bearer = header.match(/^Bearer\s+(.+)$/i);
  if (bearer?.[1]) return bearer[1].trim();
  const named = request.headers.get("x-api-key");
  return named?.trim() || null;
};

export const authenticateApiKey = async (request: Request): Promise<ApiKeyRow | null> => {
  const key = extractApiKey(request);
  if (!key || !key.startsWith(KEY_PREFIX)) return null;
  const row = await apiKeyByHash(hashApiKey(key));
  if (!row) return null;
  await touchApiKey(row.id);
  return row;
};
