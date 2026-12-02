// Blog posts of this region's site (imported, hand-written and from the admin). Rendered per
// request. Absolute URLs come from SITE_URL (src/lib/site-url.ts).
import type { APIRoute } from "astro";
import { REGION } from "../brand/regions";
import { blogWith } from "../data/blog";
import { postContentWith } from "../data/blog-content";
import { loadCms } from "../data/cms-live";
import { absoluteUrl } from "../lib/site-url";
import { urlset } from "../lib/sitemap";

export const prerender = false;

export const GET: APIRoute = async () => {
  const abs = (path: string) => absoluteUrl(path.startsWith("/media/") ? path : `${REGION.base}${path}`);
  const cms = await loadCms();
  const { indexPosts, hasPage, postImage } = blogWith(cms);
  const content = postContentWith(cms);
  return urlset(
    indexPosts
      .filter((p) => hasPage(p.slug))
      .map((p) => ({
        loc: abs(`/blog/${p.slug}/`),
        lastmod: content[p.slug]?.modified || p.date,
        image: abs(postImage(p.slug)),
      })),
  );
};
