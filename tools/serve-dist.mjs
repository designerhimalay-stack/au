// Dependency-free static server for dist/ (used by `npm start`, e.g. on Railway).
// Serves folder indexes, and the closest region's 404.html for unknown paths.
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";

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
}).listen(PORT, "0.0.0.0", () => console.log(`Serving dist/ on :${PORT}`));
