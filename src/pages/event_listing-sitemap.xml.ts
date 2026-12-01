// Events of this region's site (from the admin). Rendered per request. Absolute URLs come from
// SITE_URL (src/lib/site-url.ts).
import type { APIRoute } from "astro";
import { REGION } from "../brand/regions";
import { loadCms } from "../data/cms-live";
import { eventsWith } from "../data/services/layouts/company";
import { absoluteUrl } from "../lib/site-url";
import { urlset } from "../lib/sitemap";

export const prerender = false;

export const GET: APIRoute = async () => {
  const abs = (path: string) => absoluteUrl(path.startsWith("/media/") ? path : `${REGION.base}${path}`);
  const events = eventsWith(await loadCms());
  return urlset(events.map((e) => ({ loc: abs(`/events/${e.slug}/`), lastmod: e.end || e.start, image: abs(e.photo.src) })));
};
