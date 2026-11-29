// Pulls published CMS content from Postgres into the files the static site builds from:
//   src/data/cms/<region>.json      posts, events and papers for that region
//   public/images/cms/<id>.<ext>    cover and in-article images
//   public/files/cms/<id>-<name>    white paper downloads
// Usage: node tools/cms/pull.mjs [us au in uae]      (default: every region)
// Needs DATABASE_URL. Exit code 0 means every requested region was written.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { mediaBytes, writeOnce } from "./media.mjs";

export const ALL_REGIONS = ["us", "au", "in", "uae"];
const ROOT = process.cwd();

const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "application/pdf": "pdf", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx" };

const slugify = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const plain = (html) =>
  html.replace(/<\/(p|h2|h3|h4|li|div|tr)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
const day = (value) => new Date(value).toISOString().slice(0, 10);

/** Gives h2/h3 an id and returns the contents list for the article sidebar. */
const withHeadingIds = (html) => {
  const toc = [];
  const used = new Set();
  const out = html.replace(/<(h[23])(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_m, tag, inner) => {
    const text = plain(inner);
    let id = slugify(text) || "section";
    let n = 2;
    while (used.has(id)) id = `${slugify(text) || "section"}-${n++}`;
    used.add(id);
    if (tag.toLowerCase() === "h2") toc.push({ id, text });
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });
  return { html: out, toc };
};

export async function pull(regions = ALL_REGIONS, { log = console.log } = {}) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  const { default: pg } = await import("pg");
  const ssl = /^(1|true|require)$/i.test(process.env.DATABASE_SSL || "") ? { rejectUnauthorized: false } : undefined;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 2 });
  const mediaCache = new Map();

  const media = async (id) => {
    if (!id) return null;
    if (mediaCache.has(id)) return mediaCache.get(id);
    const { rows } = await pool.query("SELECT id, mime, name, bytes, storage_key FROM media WHERE id = $1", [id]);
    const row = rows[0];
    if (!row) {
      mediaCache.set(id, null);
      return null;
    }
    const ext = EXT[row.mime] || "bin";
    const isDoc = ["pdf", "doc", "docx"].includes(ext);
    const name = isDoc ? `${id}-${slugify(row.name.replace(/\.[a-z0-9]+$/i, "")) || "file"}.${ext}` : `${id}.${ext}`;
    const rel = `${isDoc ? "files" : "images"}/cms/${name}`;
    const file = join(ROOT, "public", rel);
    const bytes = await mediaBytes(row);
    writeOnce(file, bytes);
    const result = { src: `/${rel}`, name: row.name };
    mediaCache.set(id, result);
    return result;
  };

  const rewriteMedia = async (html) => {
    const ids = [...new Set([...html.matchAll(/\/media\/(\d+)/g)].map((m) => Number(m[1])))];
    let out = html;
    for (const id of ids) {
      const item = await media(id);
      if (item) out = out.split(`/media/${id}`).join(item.src);
    }
    return out;
  };

  try {
    const { rows } = await pool.query(
      `SELECT e.id, e.kind, er.slug, er.region, e.title, e.summary, e.category, e.cover_id, e.file_id,
              e.body, e.published_at, e.updated_at, e.seo_title, e.seo_description, e.seo_keywords, e.canonical_url,
              u.first_name, u.last_name
       FROM entries e
       JOIN entry_regions er ON er.entry_id = e.id
       LEFT JOIN users u ON u.id = e.author_id
       WHERE e.status = 'published' AND er.region = ANY($1::text[])
       ORDER BY e.published_at DESC, e.id DESC`,
      [regions],
    );

    const out = Object.fromEntries(regions.map((r) => [r, { region: r, generatedAt: new Date().toISOString(), posts: [], events: [], papers: [] }]));

    for (const row of rows) {
      const body = row.body || {};
      const cover = row.cover_id ? await media(row.cover_id) : null;
      const common = {
        slug: row.slug,
        title: row.title,
        category: row.category || "",
        date: day(row.published_at),
        modified: day(row.updated_at),
        cover: cover?.src ?? null,
        coverAlt: body.coverAlt || row.title,
        seo: { title: row.seo_title, description: row.seo_description, keywords: row.seo_keywords, canonical: row.canonical_url },
      };
      const target = out[row.region];
      if (row.kind === "blog") {
        const prepared = withHeadingIds(await rewriteMedia(body.html || ""));
        const words = plain(prepared.html).split(/\s+/).filter(Boolean).length;
        const author = [row.first_name, row.last_name].filter(Boolean).join(" ") || body.authorName || "";
        target.posts.push({
          ...common,
          excerpt: row.summary || plain(prepared.html).slice(0, 200),
          author,
          words,
          minutes: Math.max(1, Math.round(words / 200)),
          toc: prepared.toc,
          faqs: [],
          html: prepared.html,
        });
      } else if (row.kind === "event") {
        target.events.push({
          slug: row.slug,
          name: row.title,
          start: body.start || common.date,
          end: body.end || body.start || common.date,
          venue: body.place || "",
          city: body.city || "",
          text: plain(await rewriteMedia(typeof body.description === "string" ? body.description : "")) || body.tagline || row.summary || "",
          register: body.register || undefined,
          photo: cover ? { src: cover.src, alt: body.coverAlt || row.title, position: "50% 50%" } : null,
        });
      } else {
        const file = row.file_id ? await media(row.file_id) : null;
        const highlights = Array.isArray(body.highlights) ? body.highlights : [];
        target.papers.push({
          slug: row.slug,
          title: row.title,
          topic: row.category || "",
          summary: row.summary || plain(body.introHtml || ""),
          points: highlights.map((h) => h.title).filter(Boolean),
          cover: cover ? { src: cover.src, alt: body.coverAlt || `Cover of ${row.title}` } : null,
          href: file?.src ?? null,
        });
      }
    }

    const dir = join(ROOT, "src", "data", "cms");
    mkdirSync(dir, { recursive: true });
    for (const region of regions) {
      writeFileSync(join(dir, `${region}.json`), JSON.stringify(out[region], null, 1));
      const d = out[region];
      log(`pull ${region}: ${d.posts.length} posts, ${d.events.length} events, ${d.papers.length} papers`);
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const asked = process.argv.slice(2).filter((a) => ALL_REGIONS.includes(a));
  pull(asked.length ? asked : ALL_REGIONS).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
