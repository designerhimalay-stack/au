// Server for dist/ (used by `npm start`, e.g. on Railway). Static files and folder indexes come from dist/.
// Anything dist/ does not hold goes to that region's server build (dist-server/<region>), which renders the
// pages that list the admin's content on request: blog, events, white papers, About and the sitemaps.
// What neither knows gets the closest region's 404.html.
// With DATABASE_URL set and the admin built (`astro build --root cms`), the admin app is
// mounted too: /admin, /api/v1 and /media go to it, everything else stays static.
import { createServer, request as httpRequest } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = join(process.cwd(), "dist");
const PORT = Number(process.env.PORT) || 3000;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".avif": "image/avif", ".gif": "image/gif", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".mp4": "video/mp4", ".webmanifest": "application/manifest+json",
};

const isFile = (p) => existsSync(p) && statSync(p).isFile();

const CMS_ENTRY = join(process.cwd(), "cms", "dist", "server", "entry.mjs");
const CMS_CLIENT = join(process.cwd(), "cms", "dist", "client");
const CMS_ROUTE = /^\/(admin|api\/v1|media)(\/|$)/;
let cms = null;
if (process.env.DATABASE_URL && existsSync(CMS_ENTRY)) {
  try {
    cms = await import(pathToFileURL(CMS_ENTRY).href);
    console.log("Admin mounted at /admin");
  } catch (error) {
    console.error("Could not load the admin app:", error);
  }
} else if (existsSync(CMS_ENTRY)) {
  console.log("Admin built but DATABASE_URL is not set: /admin is off.");
}

// One server build per region (/au, /in, /uae; everything else is the US site at /), loaded on first use.
const SERVER = join(process.cwd(), "dist-server");
const sites = new Map();
const siteFor = async (dir) => {
  const region = /^\/(au|in|uae)(\/|$)/.exec(dir)?.[1] ?? "us";
  if (!sites.has(region)) {
    const entry = join(SERVER, region, "entry.mjs");
    sites.set(region, existsSync(entry) ? import(pathToFileURL(entry).href).catch((error) => (console.error(`Could not load the ${region} server:`, error), null)) : Promise.resolve(null));
  }
  return sites.get(region);
};

function resolve(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0])).replace(/^([/\\]\.\.)+/, "");
  const abs = join(ROOT, clean);
  if (abs !== ROOT && !abs.startsWith(ROOT + sep)) return null;
  if (isFile(abs)) return abs;
  if (isFile(join(abs, "index.html"))) return join(abs, "index.html");
  if (isFile(abs + ".html")) return abs + ".html";
  return null;
}

createServer(async (req, res) => {
  const path = req.url || "/";
  const dir = path.split("?")[0];
  if (cms && CMS_ROUTE.test(dir)) {
    return cms.handler(req, res, () => res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found"));
  }
  if (cms && dir.startsWith("/_cms/")) {
    const asset = join(CMS_CLIENT, normalize(decodeURIComponent(dir)));
    if (asset.startsWith(CMS_CLIENT + sep) && isFile(asset)) {
      res.writeHead(200, { "Content-Type": TYPES[extname(asset).toLowerCase()] || "application/octet-stream", "Cache-Control": "public, max-age=31536000, immutable" });
      return void createReadStream(asset).pipe(res);
    }
  }
  if (/^\/\.[^/]/.test(dir)) return void res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
  // Folder URLs without a trailing slash redirect, so relative links resolve.
  const abs = join(ROOT, normalize(decodeURIComponent(dir)));
  if (!dir.endsWith("/") && !extname(dir) && existsSync(abs) && statSync(abs).isDirectory()) {
    res.writeHead(301, { Location: dir + "/" + (path.includes("?") ? "?" + path.split("?")[1] : "") }).end();
    return;
  }
  let file = resolve(path);
  const notFound = () => {
    const region = /^\/(au|in|uae)(\/|$)/.exec(dir)?.[1];
    const page = [region && join(ROOT, region, "404.html"), join(ROOT, "404.html")].find((p) => p && isFile(p)) ?? null;
    if (!page) return void res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    res.writeHead(404, { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" });
    if (req.method === "HEAD") return void res.end();
    createReadStream(page).pipe(res);
  };
  if (!file) {
    const site = await siteFor(dir);
    if (!site) return notFound();
    return site.handler(req, res, notFound);
  }
  const type = TYPES[extname(file).toLowerCase()] || "application/octet-stream";
  const immutable = /[\\/]_astro[\\/]|[\\/]_opt[\\/]/.test(file);
  const headers = { "Content-Type": type, "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache" };
  if (!immutable) {
    // Pages must always revalidate so a cached HTML page never points at a rebuild's
    // deleted, hash-named /_astro bundle (see the "no spinner" cache bug this fixed).
    const stat = statSync(file);
    const etag = `"${stat.size.toString(16)}-${stat.mtimeMs.toString(16)}"`;
    headers.ETag = etag;
    headers["Last-Modified"] = stat.mtime.toUTCString();
    if (req.headers["if-none-match"] === etag || req.headers["if-modified-since"] === headers["Last-Modified"]) {
      res.writeHead(304, headers);
      return void res.end();
    }
  }
  res.writeHead(200, headers);
  if (req.method === "HEAD") return void res.end();
  createReadStream(file).pipe(res);
}).listen(PORT, "0.0.0.0", () => {
  console.log(`Serving dist/ on :${PORT}`);
  // The admin starts its database setup on its first request; make that request now.
  if (cms) httpRequest({ host: "127.0.0.1", port: PORT, path: "/admin/login/", headers: { "x-cms-warmup": "1" } }, (r) => r.resume()).on("error", () => {}).end();
});
