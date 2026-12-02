import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* The admin comments screens are per post: the blog list shows a count badge, and the post's own
   page lists that post's thread. These tests mock pg and drive the module the pages call. */

const queryMock = vi.fn();

vi.mock("pg", () => ({
  default: {
    Pool: vi.fn().mockImplementation(() => ({ query: queryMock })),
  },
}));

const load = async () => {
  vi.resetModules();
  return import("./comments");
};

beforeEach(() => {
  process.env.DATABASE_URL = "postgres://127.0.0.1:5432/aptacloud_cms";
  queryMock.mockReset();
});

afterEach(() => {
  delete process.env.DATABASE_URL;
  vi.resetModules();
});

describe("commentKey", () => {
  it("files a count under one region's thread on one post", async () => {
    const { commentKey } = await load();
    expect(commentKey("in", "my-post")).toBe("in:my-post");
  });
});

describe("commentCounts", () => {
  it("counts every comment, hidden ones included, grouped per post", async () => {
    queryMock.mockResolvedValue({
      rows: [
        { region: "us", slug: "a", n: 3 },
        { region: "in", slug: "a", n: 1 },
      ],
    });

    const { commentCounts, commentKey } = await load();
    const counts = await commentCounts();

    expect(counts.get(commentKey("us", "a"))).toBe(3);
    expect(counts.get(commentKey("in", "a"))).toBe(1);
    expect(String(queryMock.mock.calls[0][0])).toMatch(/GROUP BY region, slug/);
  });

  it("returns an empty map when there are no comments", async () => {
    queryMock.mockResolvedValue({ rows: [] });

    const { commentCounts } = await load();
    expect((await commentCounts()).size).toBe(0);
  });
});

describe("listCommentsForPost", () => {
  it("scopes the query to the post and the given regions", async () => {
    queryMock.mockResolvedValue({ rows: [] });

    const { listCommentsForPost } = await load();
    await listCommentsForPost("my-post", ["au"]);

    const [sql, params] = queryMock.mock.calls[0];
    expect(String(sql)).toMatch(/WHERE slug = \$1 AND region = ANY\(\$2::text\[\]\)/);
    expect(params).toEqual(["my-post", ["au"]]);
  });

  it("does not touch the database when the person reaches no region", async () => {
    const { listCommentsForPost } = await load();
    expect(await listCommentsForPost("my-post", [])).toEqual([]);
    expect(queryMock).not.toHaveBeenCalled();
  });
});

describe("moderation scope", () => {
  it("only writes comments that lie in the allowed regions", async () => {
    queryMock.mockImplementation(async (sql: string) =>
      /^SELECT id FROM comments/.test(String(sql).trim()) ? { rows: [{ id: 7 }] } : { rowCount: 1 },
    );

    const { setCommentHidden } = await load();
    const n = await setCommentHidden([3, 7], true, ["au"]);

    expect(n).toBe(1);
    const update = queryMock.mock.calls.find((call) => /^UPDATE comments/.test(String(call[0]).trim()));
    expect(update).toBeTruthy();
    expect(update?.[1]).toEqual([[7], true]);
  });

  it("changes nothing when the scope excludes every id", async () => {
    queryMock.mockResolvedValue({ rows: [] });

    const { deleteComments } = await load();
    expect(await deleteComments([3], ["au"])).toBe(0);
    expect(queryMock.mock.calls.some((call) => /^DELETE FROM comments/.test(String(call[0]).trim()))).toBe(false);
  });

  it("deletes an allowed comment", async () => {
    queryMock.mockImplementation(async (sql: string) =>
      /^SELECT id FROM comments/.test(String(sql).trim()) ? { rows: [{ id: 5 }] } : { rowCount: 1 },
    );

    const { deleteComments } = await load();
    expect(await deleteComments([5], ["us"])).toBe(1);
  });
});
