// Comments on the blog, for the admin: count them per post, list one post's thread, hide or
// restore one, and delete one.
//
// A comment goes live the moment a visitor posts it (no approval queue), so hiding is the
// after-the-fact tool and keeps the row for the record. The public side reads and writes the same
// table through src/data/comments.ts: the site and the admin share one database.
//
// Comments are keyed by region plus post slug, so the same article on two regional sites keeps its
// own thread. The person's region scope applies as it does everywhere else: an editor limited to
// some regions only sees, and can only act on, those regions' comments.
import { getPool } from "@/cms/db";
import type { RegionId } from "@/cms/regions";

export interface CommentRow {
  id: number;
  region: RegionId;
  slug: string;
  author_name: string;
  author_email: string;
  body: string;
  hidden: boolean;
  created_at: Date;
}

/** The key a comment count is filed under: one region's thread on one post slug. */
export const commentKey = (region: string, slug: string): string => `${region}:${slug}`;

const q = async <T>(sql: string, params: unknown[] = []): Promise<T[]> =>
  (await getPool().query(sql, params)).rows as T[];

/**
 * How many comments each post has, keyed by `commentKey`. Counts every comment, hidden ones
 * included, so a post whose only comments have been hidden still shows the icon and can be
 * opened to restore them.
 */
export const commentCounts = async (): Promise<Map<string, number>> => {
  const rows = await q<{ region: string; slug: string; n: number }>(
    "SELECT region, slug, count(*)::int AS n FROM comments GROUP BY region, slug",
  );
  return new Map(rows.map((row) => [commentKey(row.region, row.slug), row.n]));
};

/** One post's thread across `regions`, newest first. Empty when `regions` is empty. */
export const listCommentsForPost = async (slug: string, regions: RegionId[]): Promise<CommentRow[]> => {
  if (!regions.length) return [];
  return q<CommentRow>(
    `SELECT id, region, slug, author_name, author_email, body, hidden, created_at
       FROM comments
      WHERE slug = $1 AND region = ANY($2::text[])
      ORDER BY created_at DESC, id DESC`,
    [slug, regions],
  );
};

/** Ids among `ids` that lie in the regions the person may reach. */
const allowedIds = async (ids: number[], scope: RegionId[] | null): Promise<number[]> => {
  if (!ids.length) return [];
  if (!scope) return ids;
  const rows = await q<{ id: number }>(
    "SELECT id FROM comments WHERE id = ANY($1::int[]) AND region = ANY($2::text[])",
    [ids, scope],
  );
  return rows.map((row) => row.id);
};

/** Hides or restores a comment; returns how many rows changed. */
export const setCommentHidden = async (ids: number[], hidden: boolean, scope: RegionId[] | null = null): Promise<number> => {
  const ok = await allowedIds(ids, scope);
  if (!ok.length) return 0;
  const result = await getPool().query("UPDATE comments SET hidden = $2 WHERE id = ANY($1::int[])", [ok, hidden]);
  return result.rowCount ?? 0;
};

/** Removes a comment for good; returns how many rows were deleted. */
export const deleteComments = async (ids: number[], scope: RegionId[] | null = null): Promise<number> => {
  const ok = await allowedIds(ids, scope);
  if (!ok.length) return 0;
  const result = await getPool().query("DELETE FROM comments WHERE id = ANY($1::int[])", [ok]);
  return result.rowCount ?? 0;
};
