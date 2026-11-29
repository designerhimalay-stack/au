import { existsSync, readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";

/* Versioned SQL in cms/src/cms/migrations/. Each file runs once and is recorded
   in schema_migrations. ensureDb and `npm run db:migrate` both call this.
   Prefer process.cwd() so the bundled server (cms/dist/server/chunks/...) still
   finds the SQL files next to the repo source on Railway. */

const migrationsDir = (): string => {
  const candidates = [
    join(process.cwd(), "cms/src/cms/migrations"),
    join(process.cwd(), "src/cms/migrations"),
    join(dirname(fileURLToPath(import.meta.url)), "migrations"),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found) {
    throw new Error(`CMS migrations folder not found. Tried: ${candidates.join(", ")}`);
  }
  return found;
};

export const applyMigrations = async (pool: pg.Pool): Promise<void> => {
  const dir = migrationsDir();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  const files = (await readdir(dir))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const done = new Set(
    (await pool.query<{ id: string }>("SELECT id FROM schema_migrations")).rows.map((row) => row.id),
  );
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(join(dir, file), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [file]);
      await client.query("COMMIT");
      console.log(`cms migrate: ${file}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
};

const loadEnvFile = (): void => {
  const path = join(process.cwd(), ".env");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
};

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  loadEnvFile();
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }
  const { default: pg } = await import("pg");
  const local = (() => {
    try {
      const host = new URL(url).hostname;
      return host === "localhost" || host === "127.0.0.1";
    } catch {
      return false;
    }
  })();
  const pool = new pg.Pool({
    connectionString: url,
    ssl: local || process.env.DATABASE_SSL === "0" ? undefined : { rejectUnauthorized: false },
  });
  try {
    await applyMigrations(pool);
    console.log("cms migrate: OK");
  } finally {
    await pool.end();
  }
}
