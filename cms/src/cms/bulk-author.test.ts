import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RegionId } from "./regions";

/* The bulk author change reuses the topic bulk action's database path. These tests
   mock pg and drive the two exported functions: applyBulkAuthor validates the author
   against the users table and setEntriesAuthor writes author_id plus updated_at. */

const queryMock = vi.fn();
const clientQuery = vi.fn();
const connectMock = vi.fn();

vi.mock("pg", () => ({
  default: {
    Pool: vi.fn().mockImplementation(() => ({ query: queryMock, connect: connectMock })),
  },
}));

const userRow = {
  id: 4,
  email: "writer@aptacloud.local",
  password_hash: "scrypt$abc$def",
  role: "admin",
  first_name: "Test",
  last_name: "Writer",
  bio: "",
  image_id: null,
  created_at: new Date(),
  updated_at: new Date(),
  regions: [],
};

const load = async () => {
  vi.resetModules();
  return import("./db");
};

beforeEach(() => {
  process.env.DATABASE_URL = "postgres://127.0.0.1:5432/aptacloud_cms";
  queryMock.mockReset();
  clientQuery.mockReset();
  connectMock.mockReset();
  connectMock.mockResolvedValue({ query: clientQuery, release: vi.fn() });
});

afterEach(() => {
  delete process.env.DATABASE_URL;
  vi.resetModules();
});

describe("bulk author change", () => {
  it("updates every selected entry and stamps updated_at", async () => {
    queryMock.mockImplementation(async (sql: string) => {
      if (/FROM users u/.test(sql)) return { rows: [userRow] };
      if (/^SELECT id FROM entries/.test(sql.trim())) {
        return { rows: [{ id: 3 }, { id: 7 }, { id: 9 }] };
      }
      throw new Error(`unexpected query: ${sql}`);
    });
    clientQuery.mockImplementation(async (sql: string) =>
      /^UPDATE entries SET author_id/.test(sql.trim()) ? { rowCount: 3 } : {},
    );

    const { applyBulkAuthor } = await load();
    const result = await applyBulkAuthor("blog", [3, 7, 9], 4, null);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.count).toBe(3);
      expect(result.author.id).toBe(4);
    }
    const update = clientQuery.mock.calls.find((call) =>
      /^UPDATE entries SET author_id/.test(String(call[0]).trim()),
    );
    expect(update).toBeTruthy();
    expect(String(update?.[0])).toMatch(/author_id = \$2/);
    expect(String(update?.[0])).toMatch(/updated_at = now\(\)/);
  });

  it("rejects an author id that is not a CMS user", async () => {
    queryMock.mockResolvedValue({ rows: [] });

    const { applyBulkAuthor } = await load();
    const result = await applyBulkAuthor("blog", [3], 999, null);

    expect(result).toEqual({ ok: false, error: "Pick an author from the CMS users list." });
    expect(clientQuery).not.toHaveBeenCalled();
  });

  it("handles an empty selection without touching the database", async () => {
    const { applyBulkAuthor } = await load();
    const result = await applyBulkAuthor("blog", [], 4, null);

    expect(result).toEqual({ ok: false, error: "Select at least one item." });
    expect(queryMock).not.toHaveBeenCalled();
    expect(clientQuery).not.toHaveBeenCalled();
  });

  it("refuses to set an author on white papers or events", async () => {
    const { applyBulkAuthor } = await load();
    const result = await applyBulkAuthor("whitepaper", [3], 4, null);

    expect(result.ok).toBe(false);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("only writes entries the region scope allows", async () => {
    queryMock.mockImplementation(async (sql: string) => {
      if (/FROM users u/.test(sql)) return { rows: [userRow] };
      if (/^SELECT e\.id FROM entries e/.test(sql.trim())) return { rows: [{ id: 7 }] };
      throw new Error(`unexpected query: ${sql}`);
    });
    clientQuery.mockImplementation(async (sql: string) =>
      /^UPDATE entries SET author_id/.test(sql.trim()) ? { rowCount: 1 } : {},
    );

    const auScope: RegionId[] = ["au"];
    const { applyBulkAuthor } = await load();
    const result = await applyBulkAuthor("blog", [3, 7], 4, auScope);

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.count).toBe(1);
  });
});
