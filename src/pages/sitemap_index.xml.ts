// The sitemap index for this region's site, at /sitemap_index.xml (US), /au/sitemap_index.xml, /in/..., /uae/...
// like the live sites. Rendered per request so it always reflects the admin's content.
import type { APIRoute } from "astro";
import { blogWith } from "../data/blog";
import { postContentWith } from "../data/blog-content";
import { loadCms } from "../data/cms-live";
import { eventsWith } from "../data/services/layouts/company";
import { newest, sitemapIndex } from "../lib/sitemap";

export const prerender = false;

const BUILT = __BUILT_AT__;

export const GET: APIRoute = async ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const url = (path: string) => new URL(`${base}${path}`, site).href;
  const cms = await loadCms();
  const { indexPosts, hasPage } = blogWith(cms);
  const content = postContentWith(cms);
  const posts = indexPosts.filter((p) => hasPage(p.slug));
  return sitemapIndex([
    { loc: url("/post-sitemap.xml"), lastmod: newest(posts.map((p) => content[p.slug]?.modified || p.date), BUILT) },
    { loc: url("/page-sitemap.xml"), lastmod: BUILT },
    { loc: url("/event_listing-sitemap.xml"), lastmod: newest(eventsWith(cms).map((e) => e.end || e.start), BUILT) },
  ]);
};
