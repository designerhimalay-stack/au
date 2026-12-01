// The site's pages: home, services, industries, company pages (blog, events and white papers lists
// included) and the privacy policy. Built from the page registry, so every new page is listed
// automatically. Absolute URLs come from SITE_URL (src/lib/site-url.ts).
import type { APIRoute } from "astro";
import { REGION } from "../brand/regions";
import { loadCms } from "../data/cms-live";
import { SERVICE_PAGES, isNoindex } from "../data/services";
import { absoluteUrl } from "../lib/site-url";
import { urlset } from "../lib/sitemap";

export const prerender = false;

const BUILT = __BUILT_AT__;

export const GET: APIRoute = async () => {
  const cms = await loadCms();
  const hidden = new Set([...(cms.events.length ? [] : ["events"]), ...(cms.papers.length ? [] : ["whitepaper"])]);
  const url = (path: string) => absoluteUrl(`${REGION.base}${path}`);
  return urlset([
    { loc: url("/"), lastmod: BUILT, priority: "1.0" },
    ...SERVICE_PAGES.filter((p) => !isNoindex(p.slug) && !hidden.has(p.slug)).map((p) => ({
      loc: url(`/${p.slug}/`),
      lastmod: BUILT,
      priority: p.category === "industries" ? "0.9" : p.category === "company" ? "0.6" : "0.8",
    })),
    { loc: url("/privacy/"), lastmod: BUILT, priority: "0.3" },
  ]);
};
