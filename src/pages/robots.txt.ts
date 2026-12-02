// robots.txt: allow the site, keep crawlers out of the admin and the form API, and point at the
// sitemaps. Crawlers only read the domain root, so the US site (at /) lists every region's sitemap
// index; the others list their own. Absolute URLs come from SITE_URL (src/lib/site-url.ts).
import type { APIRoute } from "astro";
import { REGION } from "../brand/regions";
import { absoluteUrl } from "../lib/site-url";

export const GET: APIRoute = () => {
  const folders = REGION.id === "us" ? ["", "/au", "/in", "/uae"] : [REGION.base];
  const sitemaps = folders.map((folder) => `Sitemap: ${absoluteUrl(`${folder}/sitemap_index.xml`)}`).join("\n");
  return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\n${sitemaps}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
