// Events of this region's site (hand-written and from the admin). Rendered per request.
import type { APIRoute } from "astro";
import { loadCms } from "../data/cms-live";
import { eventsWith } from "../data/services/layouts/company";
import { urlset } from "../lib/sitemap";

export const prerender = false;

export const GET: APIRoute = async ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const abs = (path: string) => new URL(path.startsWith("/media/") ? path : `${base}${path}`, site).href;
  const events = eventsWith(await loadCms());
  return urlset(events.map((e) => ({ loc: abs(`/events/${e.slug}/`), lastmod: e.end || e.start, image: abs(e.photo.src) })));
};
