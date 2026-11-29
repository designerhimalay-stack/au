// Dependency-free static server for dist/ (used by `npm start`, e.g. on Railway).
// Serves folder indexes, and the closest region's 404.html for unknown paths.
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

function resolve(urlPath) {
  const clean = normalize(decodeURIComponent(urlPath.split("?")[0])).replace(/^([/\\]\.\.)+/, "");
  const abs = join(ROOT, clean);
  if (abs !== ROOT && !abs.startsWith(ROOT + sep)) return null;
  if (isFile(abs)) return abs;
  if (isFile(join(abs, "index.html"))) return join(abs, "index.html");
  if (isFile(abs + ".html")) return abs + ".html";
  return null;
}

createServer((req, res) => {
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
  let status = 200;
  if (!file) {
    status = 404;
    const region = /^\/(au|in|uae)(\/|$)/.exec(dir)?.[1];
    file = [region && join(ROOT, region, "404.html"), join(ROOT, "404.html")].find((p) => p && isFile(p)) ?? null;
  }
  if (!file) return void res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
  const type = TYPES[extname(file).toLowerCase()] || "application/octet-stream";
  const cache = /[\\/]_astro[\\/]|[\\/]_opt[\\/]/.test(file) ? "public, max-age=31536000, immutable" : "public, max-age=300";
  res.writeHead(status, { "Content-Type": type, "Cache-Control": status === 200 ? cache : "no-cache" });
  if (req.method === "HEAD") return void res.end();
  createReadStream(file).pipe(res);
}).listen(PORT, "0.0.0.0", () => {
  console.log(`Serving dist/ on :${PORT}`);
  // The admin starts its database setup and startup sync on its first request; make that request now.
  if (cms) httpRequest({ host: "127.0.0.1", port: PORT, path: "/admin/login/", headers: { "x-cms-warmup": "1" } }, (r) => r.resume()).on("error", () => {}).end();
});
