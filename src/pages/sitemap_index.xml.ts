// The sitemap index for this region's site, at /sitemap_index.xml (US), /au/sitemap_index.xml,
// /in/..., /uae/..., the path the live WordPress sites use. Rendered per request so it always
// reflects the admin's content. Every URL comes from SITE_URL (src/lib/site-url.ts).
import type { APIRoute } from "astro";
import { REGION } from "../brand/regions";
import { blogWith } from "../data/blog";
import { postContentWith } from "../data/blog-content";
import { loadCms } from "../data/cms-live";
import { eventsWith, paperItemsWith } from "../data/services/layouts/company";
import { absoluteUrl } from "../lib/site-url";
import { newest, sitemapIndex } from "../lib/sitemap";

export const prerender = false;

const BUILT = __BUILT_AT__;

/* The US index is the root one: it also lists the three regional indexes, so every AU/IN/UAE URL
   is one hop from the file robots.txt points at (the region indexes are not linked anywhere else). */
const REGIONAL_INDEXES =
  REGION.id === "us"
    ? (["in", "au", "uae"] as const).map((r) => ({ loc: absoluteUrl(`/${r}/sitemap_index.xml`), lastmod: BUILT }))
    : [];

export const GET: APIRoute = async () => {
  const url = (path: string) => absoluteUrl(`${REGION.base}${path}`);
  const cms = await loadCms();
  const { indexPosts, hasPage } = blogWith(cms);
  const content = postContentWith(cms);
  const posts = indexPosts.filter((p) => hasPage(p.slug));
  const events = eventsWith(cms);
  const papers = paperItemsWith(cms);
  /* Author archives exist only where a byline is linked to a CMS user. */
  const authors = new Set(
    cms.posts.filter((p) => p.authorSlug && posts.some((x) => x.slug === p.slug)).map((p) => p.authorSlug),
  );
  return sitemapIndex([
    { loc: url("/post-sitemap.xml"), lastmod: newest(posts.map((p) => content[p.slug]?.modified || p.date), BUILT) },
    { loc: url("/page-sitemap.xml"), lastmod: BUILT },
    // Only where the region has events, like the live sites (US only today).
    ...(events.length ? [{ loc: url("/event_listing-sitemap.xml"), lastmod: newest(events.map((e) => e.end || e.start), BUILT) }] : []),
    // Only where the region has white papers, like the live sites (US only today).
    ...(papers.length ? [{ loc: url("/pprwph_white-sitemap.xml"), lastmod: BUILT }] : []),
    ...(authors.size ? [{ loc: url("/author-sitemap.xml"), lastmod: BUILT }] : []),
    ...REGIONAL_INDEXES,
  ]);
};
