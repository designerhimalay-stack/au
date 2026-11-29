// Imports content into the admin database: the blog posts of the live WordPress sites (aptacloud.com, /in and
// /uae), each into its own region, plus the events and white paper that are hand-written in this repo
// (src/data/services/layouts/company.ts) so they can be managed in the admin. Read-only on the WordPress side
// (public REST API, no login).
//
//   node tools/cms/import-wp.mjs                         dry run: fetch, convert and report; writes nothing
//   node tools/cms/import-wp.mjs --apply                 write to the database (and the bucket)
//
// Options
//   --kind blog,event,whitepaper  what to import (default: all three)
//   --region us|au|in|uae   only these regions (repeat or comma-separate). Default: blogs go to us, in and uae
//                           (AU has no live site, so its blog starts empty); events and the white paper go to all
//                           four, because every region's site shows them today.
//   --existing skip|update  what to do with a post whose slug is already in that region: leave it (default) or
//                           replace it with the imported version
//   --limit N               first N posts per region (to try it out)
//   --status published|draft  status of the imported entries (default: published)
//   --cache DIR             where raw API responses and the report go (default: .cache/wp-import)
//   --refresh               fetch the API again instead of using the cache
//
// Needs for --apply: DATABASE_URL (use Railway's public URL from outside Railway; DATABASE_SSL=0 for a local
// database) and the bucket variables the web service uses (BUCKET, ACCESS_KEY_ID, SECRET_ACCESS_KEY, ENDPOINT).
// Without a bucket, files go to .data/media, and only for a local database.
//
// The first 77 posts were already curated into this repo (src/data/blog, client-reviewed excerpts and fixes).
// For those slugs the curated text, excerpt and images are imported instead of the live copy, so nothing the
// site already shows gets worse. Every other post is converted from the live HTML (tools/cms/wp-clean.mjs).
//
// Events and white papers are not imported: the live sites have one of each, and both are already in the
// site's own content (src/data/services/layouts/company.ts).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanHtml, decode, plainText } from "./wp-clean.mjs";
import { toUS } from "../region/spelling.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SOURCES = {
  us: { origin: "https://aptacloud.com", base: "" },
  in: { origin: "https://aptacloud.com/in", base: "/in" },
  uae: { origin: "https://aptacloud.com/uae", base: "/uae" },
};
const UA = { "User-Agent": "AptaCloudContentMigration/1.0" };

/* ── Arguments ── */

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const option = (name, fallback) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 && argv[at + 1] && !argv[at + 1].startsWith("--") ? argv[at + 1] : fallback;
};
const optionList = (name) =>
  argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] ? argv[i + 1].split(",") : [])).map((s) => s.trim()).filter(Boolean);

const APPLY = flag("apply");
const EXISTING = option("existing", "skip");
const LIMIT = Number(option("limit", "0")) || 0;
const STATUS = option("status", "published");
const CACHE = join(ROOT, option("cache", ".cache/wp-import"));
const REFRESH = flag("refresh");
const ALL_REGIONS = ["us", "au", "in", "uae"];
const KINDS = new Set(optionList("kind").length ? optionList("kind") : ["blog", "event", "whitepaper"]);
for (const k of KINDS) if (!["blog", "event", "whitepaper"].includes(k)) throw new Error(`Unknown kind "${k}". Use blog, event or whitepaper.`);
const picked = optionList("region");
for (const r of picked) if (!ALL_REGIONS.includes(r)) throw new Error(`Unknown region "${r}". Use ${ALL_REGIONS.join(", ")}.`);
const regions = (picked.length ? picked : Object.keys(SOURCES)).filter((r) => SOURCES[r]);
const staticRegions = picked.length ? picked : ALL_REGIONS;
if (!["skip", "update"].includes(EXISTING)) throw new Error('--existing must be "skip" or "update".');
if (!["published", "draft"].includes(STATUS)) throw new Error('--status must be "published" or "draft".');
mkdirSync(CACHE, { recursive: true });

const log = (...a) => console.log(...a);
const slugify = (s) => decode(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const trimTo = (text, max) => (text.length > max ? `${text.slice(0, text.lastIndexOf(" ", max - 3))}…` : text);

/* ── The WordPress side ── */

const FIELDS = "id,slug,link,title,date_gmt,modified_gmt,excerpt,content,yoast_head_json,_links,_embedded";

async function fetchAll(region) {
  const file = join(CACHE, `${region}-posts.json`);
  if (!REFRESH && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const out = [];
  for (let page = 1; ; page++) {
    const url = `${SOURCES[region].origin}/wp-json/wp/v2/posts?per_page=50&page=${page}&_embed=author,wp:featuredmedia,wp:term&_fields=${FIELDS}`;
    const r = await fetch(url, { headers: UA });
    if (r.status === 400) break;
    if (!r.ok) throw new Error(`${url} answered ${r.status}`);
    const batch = await r.json();
    out.push(...batch);
    const pages = Number(r.headers.get("x-wp-totalpages") || 1);
    log(`  ${region}: fetched page ${page}/${pages}`);
    if (page >= pages) break;
  }
  writeFileSync(file, JSON.stringify(out));
  return out;
}

/* ── Curated posts already in this repo (src/data/blog) ── */

function curatedFor(region) {
  const src = readFileSync(join(ROOT, "src/data/blog.ts"), "utf8");
  const list = { us: "POSTS", in: "IN_POSTS", uae: "UAE_POSTS" }[region];
  const start = src.indexOf(`export const ${list}: Post[] = [`);
  const block = src.slice(start, src.indexOf("];", start));
  const meta = JSON.parse(readFileSync(join(ROOT, "src/data/blog/meta.json"), "utf8"));
  const out = new Map();
  for (const m of block.matchAll(/\{ slug: "([^"]+)", title: "((?:[^"\\]|\\.)*)", category: "((?:[^"\\]|\\.)*)", date: "([^"]+)" \}/g)) {
    const [, slug, title, category, date] = m;
    const file = join(ROOT, "src/data/blog/posts", `${slug}.json`);
    if (!existsSync(file)) continue;
    const content = JSON.parse(readFileSync(file, "utf8"));
    const spell = region === "us" ? toUS : (s) => s;
    out.set(slug, {
      title: spell(JSON.parse(`"${title}"`)),
      category: spell(JSON.parse(`"${category}"`)),
      date,
      content,
      excerpt: meta[slug]?.excerpt ?? content.excerpt,
      cover: join(ROOT, "public/images/blog/posts", `${slug}.jpg`),
    });
  }
  return out;
}

/* ── Database and storage ── */

let pool = null;
let sharp = null;
const media = { bucket: null, s3: null, cache: new Map(), created: 0 };

const localHost = (url) => {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
};

async function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const { default: pg } = await import("pg");
  pool = new pg.Pool({
    connectionString: url,
    max: 3,
    ssl: localHost(url) || process.env.DATABASE_SSL === "0" ? undefined : { rejectUnauthorized: false },
  });
  await pool.query("SELECT 1");
  return pool;
}

const TIGRIS_API = "https://t3.storageapi.dev";
const storageEndpoint = (raw) => {
  const value = raw?.trim();
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value)) return value.replace(/\/+$/, "").replace(/t3\.storage\.dev$/i, "t3.storageapi.dev");
  if (/tigris|storageapi|storage\.dev/i.test(value)) return TIGRIS_API;
  return undefined;
};

async function setupStorage() {
  const env = (...names) => names.map((n) => process.env[n]?.trim()).find(Boolean);
  const bucket = env("BUCKET", "AWS_S3_BUCKET");
  const accessKeyId = env("ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID");
  const secretAccessKey = env("SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY");
  const endpoint = storageEndpoint(env("ENDPOINT", "AWS_ENDPOINT_URL"));
  if (bucket && accessKeyId && secretAccessKey && endpoint) {
    const { S3Client } = await import("@aws-sdk/client-s3");
    const forced = (env("S3_FORCE_PATH_STYLE", "S3_PATH_STYLE") || "").toLowerCase();
    const pathStyle = ["1", "true", "yes"].includes(forced) || (!["0", "false", "no"].includes(forced) && /storage\.railway\.app/i.test(endpoint));
    const config = { region: env("REGION", "AWS_REGION") || "auto", endpoint, credentials: { accessKeyId, secretAccessKey } };
    media.bucket = bucket;
    media.s3 = { primary: new S3Client({ ...config, forcePathStyle: pathStyle }), other: new S3Client({ ...config, forcePathStyle: !pathStyle }) };
    return;
  }
  if (!localHost(process.env.DATABASE_URL || "")) {
    throw new Error("The bucket is not configured (BUCKET, ACCESS_KEY_ID, SECRET_ACCESS_KEY, ENDPOINT). Refusing to keep files on disk for a remote database.");
  }
  log(`No bucket variables: files will be kept under ${process.env.CMS_MEDIA_DIR || ".data/media"} (local database).`);
}

const objectKey = (id, name) => `media/${id}/${name.replace(/[^\w.\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "file"}`;

async function putObject(key, bytes, mime) {
  if (media.s3) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    const command = () => new PutObjectCommand({ Bucket: media.bucket, Key: key, Body: bytes, ContentType: mime });
    try {
      await media.s3.primary.send(command());
    } catch (first) {
      if (!/NoSuchBucket|PermanentRedirect|TemporaryRedirect|UnknownError|ENOTFOUND|getaddrinfo/i.test(`${first?.name} ${first?.message}`)) throw first;
      await media.s3.other.send(command());
    }
    return;
  }
  const path = join(process.env.CMS_MEDIA_DIR || join(ROOT, ".data", "media"), ...key.split("/"));
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
}

/** Stores a picture (resized to at most 1600px wide, as the first imports were) and returns its media id and size. */
async function storeImage(source, bytes) {
  const key = `${source}`;
  if (media.cache.has(key)) return media.cache.get(key);
  sharp ??= (await import("sharp")).default;
  const img = sharp(bytes).rotate();
  const meta = await img.metadata();
  const png = Boolean(meta.hasAlpha);
  const resized = img.resize({ width: Math.min(meta.width ?? 1600, 1600), withoutEnlargement: true });
  const { data, info } = await (png ? resized.png({ compressionLevel: 9 }) : resized.jpeg({ quality: 82, mozjpeg: true, progressive: true })).toBuffer({ resolveWithObject: true });
  const mime = png ? "image/png" : "image/jpeg";
  const stem = decodeURIComponent(source.split("?")[0].split("/").pop() || "image").replace(/\.[a-z0-9]+$/i, "").slice(0, 60) || "image";
  const name = `${stem}.${png ? "png" : "jpg"}`;
  const { rows } = await pool.query("INSERT INTO media (mime, name, bytes, storage_key) VALUES ($1, $2, NULL, NULL) RETURNING id", [mime, name]);
  const id = rows[0].id;
  const objKey = objectKey(id, name);
  try {
    await putObject(objKey, data, mime);
    await pool.query("UPDATE media SET storage_key = $2 WHERE id = $1", [id, objKey]);
  } catch (error) {
    await pool.query("DELETE FROM media WHERE id = $1", [id]);
    throw error;
  }
  const result = { id, width: info.width, height: info.height };
  media.cache.set(key, result);
  media.created++;
  return result;
}

async function download(src) {
  const url = new URL(src, "https://aptacloud.com/");
  const original = url.href.replace(/-\d+x\d+(\.\w+)$/, "$1");
  for (const u of new Set([original, url.href])) {
    try {
      const r = await fetch(u, { headers: UA });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
    } catch {
      /* try the next address */
    }
  }
  return null;
}

const readLocal = (path) => (existsSync(path) ? readFileSync(path) : null);

/** Replaces the __IMGn__ placeholders (live posts) or /images/... paths (curated posts) with /media/<id>. */
async function attachImages(html, images, load, warnings, label) {
  let out = html;
  for (const [i, src] of images.entries()) {
    const bytes = await load(src);
    let saved = null;
    try {
      saved = bytes ? await storeImage(src, bytes) : null;
    } catch (error) {
      warnings.push(`${label}: image ${src} could not be processed (${error.message})`);
    }
    if (!saved) {
      if (!bytes) warnings.push(`${label}: image ${src} not found; removed from the article`);
      out = out.replace(new RegExp(`<img[^>]*src="(?:__IMG${i}__|${src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})"[^>]*>`), "");
      continue;
    }
    const tag = `src="/media/${saved.id}" width="${saved.width}" height="${saved.height}"`;
    out = out.replace(new RegExp(`src="(?:__IMG${i}__|${src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})"(?:\\s+width="\\d+"\\s+height="\\d+")?`), tag);
  }
  return out;
}

/* ── Topics and authors ── */

const topics = { byName: new Map(), added: new Set() };
async function loadTopics() {
  if (!pool) return;
  const { rows } = await pool.query("SELECT id, name FROM topics");
  for (const t of rows) topics.byName.set(t.name.toLowerCase(), t.id);
}
async function topicId(name) {
  const key = name.toLowerCase();
  if (topics.byName.has(key)) return topics.byName.get(key);
  topics.added.add(name);
  if (!APPLY) return null;
  let slug = slugify(name) || "topic";
  const clash = await pool.query("SELECT 1 FROM topics WHERE slug = $1", [slug]);
  if (clash.rowCount) slug = `${slug}-${topics.byName.size + 1}`;
  const { rows } = await pool.query("INSERT INTO topics (name, slug) VALUES ($1, $2) RETURNING id", [name, slug]);
  topics.byName.set(key, rows[0].id);
  return rows[0].id;
}

const authors = new Map();
async function loadAuthors() {
  if (!pool) return;
  const { rows } = await pool.query("SELECT id, first_name, last_name FROM users");
  for (const u of rows) authors.set(`${u.first_name} ${u.last_name}`.trim().toLowerCase(), u.id);
}

/* ── One post ── */

const wpCategory = (post) => {
  const terms = (post._embedded?.["wp:term"] ?? []).flat().filter((t) => t.taxonomy === "category");
  const named = terms.map((t) => decode(t.name)).filter((n) => n && !/^uncategori[sz]ed$/i.test(n));
  return named[0] ?? "";
};

async function prepare(region, post, curated, warnings) {
  const label = `${region}/${post.slug}`;
  const wpTitle = decode(post.title?.rendered ?? "").trim();
  const author = decode(post._embedded?.author?.[0]?.name ?? "").trim();
  const yoast = post.yoast_head_json ?? {};
  const base = {
    slug: post.slug,
    published_at: `${post.date_gmt}Z`,
    updated_at: `${post.modified_gmt}Z`,
    seo_title: trimTo(decode(yoast.title ?? ""), 200),
    seo_description: trimTo(decode(yoast.description ?? ""), 400),
    importedFrom: post.link,
    wpId: post.id,
    authorName: author,
  };

  if (curated) {
    const images = [...new Set([...curated.content.html.matchAll(/src="(\/images\/[^"]+)"/g)].map((m) => m[1]))];
    return {
      ...base,
      mode: "curated",
      title: curated.title,
      category: curated.category,
      summary: curated.excerpt,
      html: curated.content.html,
      images,
      loadImage: (src) => readLocal(join(ROOT, "public", src)),
      cover: { source: `/images/blog/posts/${post.slug}.jpg`, bytes: () => readLocal(curated.cover), alt: curated.title },
      published_at: `${curated.date}T12:00:00Z`,
      updated_at: `${(curated.content.modified || curated.date).slice(0, 10)}T12:00:00Z`,
    };
  }

  const cleaned = cleanHtml(post.content?.rendered ?? "", wpTitle);
  if (plainText(cleaned.html).split(" ").length < 80) warnings.push(`${label}: very short after cleaning (${plainText(cleaned.html).split(" ").length} words); check it`);
  const mediaItem = post._embedded?.["wp:featuredmedia"]?.[0];
  const coverUrl = mediaItem?.source_url;
  if (!coverUrl) warnings.push(`${label}: no featured image`);
  const summary = trimTo(decode(yoast.description || plainText(post.excerpt?.rendered ?? "")), 300);
  return {
    ...base,
    mode: "live",
    title: wpTitle,
    category: wpCategory(post),
    summary,
    html: cleaned.html,
    images: cleaned.images,
    loadImage: download,
    cover: coverUrl ? { source: coverUrl, bytes: () => download(coverUrl), alt: decode(mediaItem.alt_text || "") || wpTitle } : null,
  };
}

async function write(region, p, existingId, warnings) {
  const label = `${region}/${p.slug}`;
  const kind = p.kind ?? "blog";
  const html = p.html === undefined ? "" : await attachImages(p.html, p.images, p.loadImage, warnings, label);
  let coverId = null;
  if (p.cover) {
    const bytes = await p.cover.bytes();
    if (bytes) {
      try {
        coverId = (await storeImage(p.cover.source, bytes)).id;
      } catch (error) {
        warnings.push(`${label}: cover could not be processed (${error.message})`);
      }
    } else warnings.push(`${label}: cover ${p.cover.source} could not be downloaded`);
  }
  const topic = kind === "blog" && p.category ? await topicId(p.category) : null;
  const authorId = kind === "blog" ? authors.get(p.authorName.toLowerCase()) ?? null : null;
  const body = p.body
    ? { ...p.body, coverAlt: p.cover?.alt ?? p.title }
    : {
        html,
        coverAlt: p.cover?.alt ?? p.title,
        authorName: authorId ? "" : p.authorName || "AptaCloud",
        importedFrom: p.importedFrom,
        wpId: p.wpId,
      };
  const values = [p.slug, p.title, STATUS, p.summary, p.category, topic, authorId, coverId, JSON.stringify(body), p.published_at, p.updated_at, p.seo_title, p.seo_description];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (existingId) {
      const old = (await client.query("SELECT cover_id, body FROM entries WHERE id = $1 FOR UPDATE", [existingId])).rows[0];
      await client.query(
        `UPDATE entries SET slug=$1, title=$2, status=$3, summary=$4, category=$5, topic_id=$6, author_id=$7, cover_id=$8,
                body=$9::jsonb, published_at=$10, updated_at=$11, seo_title=$12, seo_description=$13
         WHERE id=$14`,
        [...values, existingId],
      );
      await client.query("COMMIT");
      await releaseUnused(old);
    } else {
      const { rows } = await client.query(
        `INSERT INTO entries (kind, slug, title, status, summary, category, topic_id, author_id, cover_id, body, published_at, updated_at, seo_title, seo_description)
         VALUES ($14, $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13) RETURNING id`,
        [...values, kind],
      );
      await client.query("INSERT INTO entry_regions (entry_id, region, kind, slug) VALUES ($1, $2, $4, $3)", [rows[0].id, region, p.slug, kind]);
      await client.query("COMMIT");
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** After a replace, deletes the previous cover and article pictures nothing else uses any more. */
async function releaseUnused(old) {
  const ids = new Set([old.cover_id, ...[...String(old.body?.html ?? "").matchAll(/\/media\/(\d+)/g)].map((m) => Number(m[1]))].filter(Boolean));
  for (const id of ids) {
    const { rows } = await pool.query(
      `DELETE FROM media WHERE id = $1
         AND NOT EXISTS (SELECT 1 FROM users WHERE image_id = $1)
         AND NOT EXISTS (SELECT 1 FROM entries WHERE cover_id = $1 OR file_id = $1)
         AND NOT EXISTS (SELECT 1 FROM entries e WHERE e.body::text LIKE '%/media/' || $1::text || '%')
       RETURNING storage_key`,
      [id],
    );
    if (rows[0]?.storage_key && media.s3) {
      const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
      await media.s3.primary.send(new DeleteObjectCommand({ Bucket: media.bucket, Key: rows[0].storage_key })).catch(() => {});
    }
  }
}

/* ── Run ── */

log(APPLY ? "APPLY: writing to the database." : "DRY RUN: nothing is written. Add --apply to import.");
if (APPLY) {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set.");
  await connect();
  await setupStorage();
} else if (process.env.DATABASE_URL) {
  await connect().catch((error) => log(`(Database not reachable, so "new vs existing" is not checked: ${error.message})`));
}
await loadTopics();
await loadAuthors();

const report = { mode: APPLY ? "apply" : "dry-run", regions: {}, redirects: [] };
const warnings = [];

if (KINDS.has("blog")) {
  for (const region of regions) {
    log(`\n=== ${region} (${SOURCES[region].origin}) ===`);
    const posts = (await fetchAll(region)).slice(0, LIMIT || undefined);
    const curated = curatedFor(region);
    const taken = new Map();
    if (pool) {
      const { rows } = await pool.query("SELECT er.slug, er.entry_id FROM entry_regions er WHERE er.region = $1 AND er.kind = 'blog'", [region]);
      for (const r of rows) taken.set(r.slug, r.entry_id);
    }
    const counts = { live: posts.length, curated: 0, converted: 0, created: 0, updated: 0, skipped: 0, failed: 0, images: 0, noCover: 0 };
    const seen = new Set();
    for (const post of posts) {
      if (!post.slug || post.slug === "hello-world" || seen.has(post.slug)) continue;
      seen.add(post.slug);
      const existingId = taken.get(post.slug) ?? null;
      if (existingId && EXISTING === "skip") {
        counts.skipped++;
        continue;
      }
      try {
        const p = await prepare(region, post, curated.get(post.slug), warnings);
        counts[p.mode === "curated" ? "curated" : "converted"]++;
        counts.images += p.images.length;
        if (!p.cover) counts.noCover++;
        if (p.category) await topicId(p.category);
        if (APPLY) await write(region, p, existingId, warnings);
        counts[existingId ? "updated" : "created"]++;
        const path = new URL(post.link).pathname;
        const next = `${SOURCES[region].base}/blog/${post.slug}/`;
        if (path !== next) report.redirects.push([path, next]);
        if (APPLY) log(`  ${existingId ? "updated" : "created"} ${post.slug} (${p.mode})`);
      } catch (error) {
        counts.failed++;
        warnings.push(`${region}/${post.slug}: ${error.message}`);
      }
    }
    report.regions[region] = counts;
    log(`  live posts: ${counts.live}   curated (from the repo): ${counts.curated}   converted from live HTML: ${counts.converted}`);
    log(`  ${APPLY ? "created" : "would create"}: ${counts.created}   ${APPLY ? "updated" : "would update"}: ${counts.updated}   skipped (already there): ${counts.skipped}   failed: ${counts.failed}`);
    log(`  images in articles: ${counts.images}   posts without a cover: ${counts.noCover}`);
  }
}

/* ── Events and the white paper, from this repo ── */

const COMPANY = readFileSync(join(ROOT, "src/data/services/layouts/company.ts"), "utf8");
const jsonString = (s) => JSON.parse(`"${s}"`);

function staticEvents() {
  const start = COMPANY.indexOf("const STATIC_EVENTS: CompanyEvent[] = [");
  const block = COMPANY.slice(start, COMPANY.indexOf("\n];", start));
  const field = (chunk, name) => {
    const m = chunk.match(new RegExp(`\\b${name}: "((?:[^"\\\\]|\\\\.)*)"`));
    return m ? jsonString(m[1]) : "";
  };
  const events = block.split(/\n  \{\n/).slice(1).map((chunk) => ({
    slug: field(chunk, "slug"),
    name: field(chunk, "name"),
    start: field(chunk, "start"),
    end: field(chunk, "end"),
    venue: field(chunk, "venue"),
    city: field(chunk, "city"),
    text: field(chunk, "text"),
    register: field(chunk, "register"),
    alt: field(chunk, "alt"),
  }));
  const expected = (block.match(/^ {4}slug: /gm) ?? []).length;
  if (!events.length || events.length !== expected || events.some((e) => !e.slug || !e.name || !e.start)) {
    throw new Error("Could not read the hand-written events from company.ts; its layout changed.");
  }
  return events;
}

function staticPaper() {
  const at = COMPANY.indexOf('kind: "papers",');
  const chunk = COMPANY.slice(at, COMPANY.indexOf("kind: \"posts\"", at));
  const field = (name) => {
    const m = chunk.match(new RegExp(`\\b${name}: "((?:[^"\\\\]|\\\\.)*)"`));
    return m ? jsonString(m[1]) : "";
  };
  const points = [...(chunk.match(/points: \[([^\]]*)\]/)?.[1] ?? "").matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => jsonString(m[1]));
  const cover = chunk.match(/cover: \{ src: `\$\{C\}([^`]+)`/)?.[1];
  const href = field("href");
  const paper = { title: field("title"), topic: field("topic"), summary: field("summary"), points, alt: field("alt"), cover: cover ? `/images/photos/company${cover}` : "", slug: slugify(href.split("/").filter(Boolean).pop() ?? field("title")) };
  if (!paper.title || !paper.summary || !paper.points.length) throw new Error("Could not read the hand-written white paper from company.ts; its layout changed.");
  return paper;
}

const coverFrom = (path, alt) => ({ source: path, bytes: () => readLocal(join(ROOT, "public", path)), alt });

function eventEntry(region, e) {
  const spell = region === "us" ? toUS : (s) => s;
  const text = spell(e.text);
  return {
    kind: "event",
    slug: e.slug,
    title: spell(e.name),
    category: "",
    summary: text,
    published_at: `${e.start}T12:00:00Z`,
    updated_at: `${e.end || e.start}T12:00:00Z`,
    seo_title: "",
    seo_description: "",
    cover: coverFrom(`/images/photos/company/events/${e.slug}.jpg`, e.alt || e.name),
    body: {
      tagline: "",
      description: `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`,
      start: e.start,
      end: e.end || e.start,
      dates: [e.start, e.end].filter(Boolean).join(" – "),
      place: spell(e.venue),
      city: spell(e.city),
      register: e.register,
    },
  };
}

function paperEntry(region, pp) {
  const spell = region === "us" ? toUS : (s) => s;
  return {
    kind: "whitepaper",
    slug: pp.slug,
    title: spell(pp.title),
    category: spell(pp.topic),
    summary: spell(pp.summary),
    published_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    seo_title: "",
    seo_description: "",
    cover: pp.cover ? coverFrom(pp.cover, pp.alt || `Cover of ${pp.title}`) : null,
    body: {
      introHtml: "",
      intro: [spell(pp.summary)],
      highlightsTitle: "Key highlights",
      highlights: pp.points.map((t) => ({ title: spell(t), body: "" })),
    },
  };
}

const staticJobs = [];
if (KINDS.has("event")) for (const e of staticEvents().slice(0, LIMIT || undefined)) staticJobs.push((r) => eventEntry(r, e));
if (KINDS.has("whitepaper")) {
  const pp = staticPaper();
  staticJobs.push((r) => paperEntry(r, pp));
}

if (staticJobs.length) {
  const counts = {};
  for (const region of staticRegions) {
    for (const make of staticJobs) {
      const entry = make(region);
      const c = (counts[`${region} ${entry.kind}`] ??= { created: 0, updated: 0, skipped: 0, failed: 0 });
      const existing = pool
        ? (await pool.query("SELECT entry_id FROM entry_regions WHERE region = $1 AND kind = $2 AND slug = $3", [region, entry.kind, entry.slug])).rows[0]?.entry_id ?? null
        : null;
      if (existing && EXISTING === "skip") {
        c.skipped++;
        continue;
      }
      try {
        if (APPLY) await write(region, entry, existing, warnings);
        c[existing ? "updated" : "created"]++;
        if (APPLY) log(`  ${existing ? "updated" : "created"} ${region} ${entry.kind}: ${entry.slug}`);
      } catch (error) {
        c.failed++;
        warnings.push(`${region}/${entry.kind}/${entry.slug}: ${error.message}`);
      }
    }
  }
  report.static = counts;
  log("\n=== events and white paper (from this repo) ===");
  for (const [k, c] of Object.entries(counts)) {
    log(`  ${k.padEnd(16)} ${APPLY ? "created" : "would create"}: ${c.created}   ${APPLY ? "updated" : "would update"}: ${c.updated}   skipped (already there): ${c.skipped}   failed: ${c.failed}`);
  }
}

report.newTopics = [...topics.added];
report.warnings = warnings;
report.mediaCreated = media.created;
writeFileSync(join(CACHE, "report.json"), JSON.stringify(report, null, 1));
writeFileSync(join(CACHE, "redirects.csv"), ["from,to", ...report.redirects.map((r) => r.join(","))].join("\n") + "\n");

log(`\nTopics ${APPLY ? "added" : "that would be added"}: ${report.newTopics.length ? report.newTopics.join(", ") : "none"}`);
if (APPLY) log(`Pictures stored: ${media.created}`);
log(`Warnings: ${warnings.length}`);
for (const w of warnings.slice(0, 40)) log(`  - ${w}`);
if (warnings.length > 40) log(`  ... and ${warnings.length - 40} more in ${join(CACHE, "report.json")}`);
log(`\nReport: ${join(CACHE, "report.json")}\nRedirects (old URL -> new URL): ${join(CACHE, "redirects.csv")}`);
await pool?.end();
