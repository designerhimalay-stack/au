// Blog posts of this region's site (imported, hand-written and from the admin). Rendered per request.
import type { APIRoute } from "astro";
import { blogWith } from "../data/blog";
import { postContentWith } from "../data/blog-content";
import { loadCms } from "../data/cms-live";
import { urlset } from "../lib/sitemap";

export const prerender = false;

export const GET: APIRoute = async ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const abs = (path: string) => new URL(path.startsWith("/media/") ? path : `${base}${path}`, site).href;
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
