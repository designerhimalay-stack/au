// Author archives of this region's blog (/blog/author/<slug>/), one URL per author with at least
// one published post here. The live WordPress sites carry the same file name. Rendered per request
// from Postgres; absolute URLs come from SITE_URL (src/lib/site-url.ts).
import type { APIRoute } from "astro";
import { REGION } from "../brand/regions";
import { loadCms } from "../data/cms-live";
import { blogWith } from "../data/blog";
import { absoluteUrl } from "../lib/site-url";
import { urlset } from "../lib/sitemap";

export const prerender = false;

export const GET: APIRoute = async () => {
  const abs = (path: string) => absoluteUrl(`${REGION.base}${path}`);
  const cms = await loadCms();
  const { indexPosts } = blogWith(cms);
  const byline = new Map<string, string>();
  for (const p of cms.posts) {
    if (!p.authorSlug) continue;
    if (!indexPosts.some((x) => x.slug === p.slug)) continue;
    const date = p.modified || p.date;
    const current = byline.get(p.authorSlug);
    if (!current || date > current) byline.set(p.authorSlug, date);
  }
  return urlset([...byline].map(([slug, lastmod]) => ({ loc: abs(`/blog/author/${slug}/`), lastmod })));
};
