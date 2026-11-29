// The 404 for pages rendered per request: the region's own built 404 page (dist/<region>/404.html), which
// tools/serve-dist.mjs serves from the same folder.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function notFound(): Response {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const file = join(process.cwd(), "dist", base, "404.html");
  const headers = { "Cache-Control": "no-cache" };
  if (!existsSync(file)) return new Response("Not found", { status: 404, headers: { ...headers, "Content-Type": "text/plain" } });
  return new Response(readFileSync(file), { status: 404, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}
