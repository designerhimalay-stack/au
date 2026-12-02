// White papers of this region's site (from the admin), the equivalent of the live WordPress
// pprwph_white-sitemap.xml. The papers open a file or the /whitepaper/ list page; only the list
// page is a page of this site, so only it is listed. Rendered per request. Absolute URLs come
// from SITE_URL (src/lib/site-url.ts).
import type { APIRoute } from "astro";
import { REGION } from "../brand/regions";
import { loadCms } from "../data/cms-live";
import { paperItemsWith } from "../data/services/layouts/company";
import { absoluteUrl } from "../lib/site-url";
import { urlset } from "../lib/sitemap";

export const prerender = false;

const BUILT = __BUILT_AT__;

export const GET: APIRoute = async () => {
  const papers = paperItemsWith(await loadCms());
  if (papers.length === 0) return urlset([]);
  return urlset([{ loc: absoluteUrl(`${REGION.base}/whitepaper/`), lastmod: BUILT }]);
};
