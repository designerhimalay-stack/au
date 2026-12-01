// Reads the admin's published content for this region's site straight from Postgres, on request.
// Only the pages that list or show that content (blog, events, white papers, About, sitemaps) call
// this, so adding or changing content never needs a rebuild of the site. Server-side only.
//
// The read is cached for a few seconds, and the admin (same process) bumps a counter on every
// write so a saved change shows on the next page view. With no DATABASE_URL, or if the database
// cannot be reached, the site simply shows its hand-written content.
import { REGION, type RegionId } from "@/brand/regions";
import { EMPTY_CMS, type CmsData, type CmsEvent, type CmsPaper, type CmsPost } from "./cms";
import { readMinutes } from "@/lib/read-time";

const TTL_MS = 20_000;

type Row = {
  kind: "blog" | "event" | "whitepaper";
  slug: string;
  title: string;
  summary: string;
  category: string;
  cover_id: number | null;
  file_id: number | null;
  body: Record<string, unknown> | null;
  published_at: Date;
  updated_at: Date;
  seo_title: string;
  seo_description: string;
  seo_keywords: string;
  canonical_url: string;
  first_name: string | null;
  last_name: string | null;
  bio: string | null;
  image_id: number | null;
};

type PgModule = typeof import("pg");
type PgPool = InstanceType<PgModule["default"]["Pool"]>;

const g = globalThis as {
  __aptaContentVersion?: number;
  __aptaLivePool?: PgPool;
  __aptaLiveCache?: Map<string, { at: number; version: number; data: CmsData }>;
};

const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
/** The author archive path stem for a byline name (same shape as a post slug). */
export const authorSlugFor = (name: string) => slugify(name);
const plain = (html: string) =>
  html
    .replace(/<\/(p|h2|h3|h4|li|div|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
const day = (value: Date | string) => new Date(value).toISOString().slice(0, 10);
const str = (value: unknown) => (typeof value === "string" ? value : "");

/** Gives h2/h3 an id and returns the contents list for the article sidebar. */
const withHeadingIds = (html: string) => {
  const toc: { id: string; text: string }[] = [];
  const used = new Set<string>();
  const out = html.replace(/<(h[23])(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_m, tag: string, inner: string) => {
    const text = plain(inner);
    const stem = slugify(text) || "section";
    let id = stem;
    let n = 2;
    while (used.has(id)) id = `${stem}-${n++}`;
    used.add(id);
    if (tag.toLowerCase() === "h2") toc.push({ id, text });
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });
  return { html: out, toc };
};

const mediaUrl = (id: number | null) => (id ? `/media/${id}` : null);

const toData = (rows: Row[]): CmsData => {
  const data: CmsData = { posts: [], events: [], papers: [] };
  for (const row of rows) {
    const body = row.body ?? {};
    const cover = mediaUrl(row.cover_id);
    const coverAlt = str(body.coverAlt) || row.title;
    if (row.kind === "blog") {
      const prepared = withHeadingIds(str(body.html));
      const words = plain(prepared.html).split(/\s+/).filter(Boolean).length;
      /* A byline from a real CMS user carries bio and photo; a legacy free-text name does not. */
      const userFirst = (row.first_name ?? "").trim();
      const userLast = (row.last_name ?? "").trim();
      const authorLinked = Boolean(userFirst || userLast);
      const authorName = [userFirst, userLast].filter(Boolean).join(" ") || str(body.authorName);
      const post: CmsPost = {
        slug: row.slug,
        title: row.title,
        category: row.category || "",
        date: day(row.published_at),
        modified: day(row.updated_at),
        excerpt: row.summary || plain(prepared.html).slice(0, 200),
        author: authorName,
        authorBio: authorLinked ? (row.bio ?? "").trim() : "",
        authorImage: authorLinked ? mediaUrl(row.image_id) : null,
        authorSlug: authorLinked ? slugify(authorName) : "",
        words,
        minutes: readMinutes(prepared.html),
        toc: prepared.toc,
        faqs: [],
        html: prepared.html,
        cover,
        coverAlt,
        seo: { title: row.seo_title, description: row.seo_description, keywords: row.seo_keywords, canonical: row.canonical_url },
      };
      data.posts.push(post);
    } else if (row.kind === "event") {
      const start = str(body.start) || day(row.published_at);
      const event: CmsEvent = {
        slug: row.slug,
        name: row.title,
        start,
        end: str(body.end) || start,
        venue: str(body.place),
        city: str(body.city),
        text: plain(str(body.description)) || str(body.tagline) || row.summary || "",
        register: str(body.register) || undefined,
        photo: cover ? { src: cover, alt: coverAlt, position: "50% 50%" } : null,
      };
      data.events.push(event);
    } else {
      const highlights = Array.isArray(body.highlights) ? (body.highlights as { title?: string }[]) : [];
      const paper: CmsPaper = {
        slug: row.slug,
        title: row.title,
        topic: row.category || "",
        summary: row.summary || plain(str(body.introHtml)),
        points: highlights.map((h) => h.title ?? "").filter(Boolean),
        cover: cover ? { src: cover, alt: str(body.coverAlt) || `Cover of ${row.title}` } : null,
        href: mediaUrl(row.file_id),
      };
      data.papers.push(paper);
    }
  }
  return data;
};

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

/**
 * Which regions each published CMS entry appears in, keyed `kind:slug` ("blog:my-post").
 * Used for hreflang and the sitemap index so a region is only listed where the page exists.
 * Cached for a minute; empty without a database.
 */
export async function cmsSlugRegions(): Promise<Map<string, Set<RegionId>>> {
  const g2 = globalThis as { __aptaSlugRegions?: { at: number; value: Map<string, Set<RegionId>> } };
  if (g2.__aptaSlugRegions && Date.now() - g2.__aptaSlugRegions.at < 60_000) return g2.__aptaSlugRegions.value;
  const value = new Map<string, Set<RegionId>>();
  const url = process.env.DATABASE_URL;
  if (url) {
    try {
      const { rows } = await (await pool(url)).query<{ kind: string; slug: string; region: RegionId }>(
        `SELECT e.kind, er.slug, er.region
           FROM entries e
           JOIN entry_regions er ON er.entry_id = e.id
          WHERE e.status = 'published'`,
      );
      for (const row of rows) {
        const key = `${row.kind}:${row.slug}`;
        const set = value.get(key) ?? new Set<RegionId>();
        set.add(row.region);
        value.set(key, set);
      }
    } catch (error) {
      console.error("Could not read content regions from the database:", error instanceof Error ? error.message : error);
    }
  }
  g2.__aptaSlugRegions = { at: Date.now(), value };
  return value;
}

/** Published entries mapped to this region, newest first. */
export async function loadCms(): Promise<CmsData> {
  const url = process.env.DATABASE_URL;
  if (!url) return EMPTY_CMS;

  const cache = (g.__aptaLiveCache ??= new Map());
  const version = g.__aptaContentVersion ?? 0;
  const hit = cache.get(REGION.id);
  if (hit && hit.version === version && Date.now() - hit.at < TTL_MS) return hit.data;

  try {
    const { rows } = await (await pool(url)).query<Row>(
      `SELECT e.kind, er.slug, e.title, e.summary, e.category, e.cover_id, e.file_id, e.body,
              e.published_at, e.updated_at, e.seo_title, e.seo_description, e.seo_keywords, e.canonical_url,
              u.first_name, u.last_name, u.bio, u.image_id
       FROM entries e
       JOIN entry_regions er ON er.entry_id = e.id
       LEFT JOIN users u ON u.id = e.author_id
       WHERE e.status = 'published' AND er.region = $1
       ORDER BY e.published_at DESC, e.id DESC`,
      [REGION.id],
    );
    const data = toData(rows);
    cache.set(REGION.id, { at: Date.now(), version, data });
    return data;
  } catch (error) {
    console.error("Could not read content from the database:", error instanceof Error ? error.message : error);
    return hit?.data ?? EMPTY_CMS;
  }
}
