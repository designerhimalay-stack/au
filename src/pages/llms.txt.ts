// /llms.txt for this region: the key pages and the newest posts, generated from the site's own
// data so it cannot go stale. Absolute URLs come from SITE_URL (src/lib/site-url.ts).
import type { APIRoute } from "astro";
import { BRAND } from "../brand/brand";
import { REGION } from "../brand/regions";
import { blogWith } from "../data/blog";
import { loadCms } from "../data/cms-live";
import { SERVICE_PAGES, isNoindex } from "../data/services";
import { absoluteUrl } from "../lib/site-url";

export const prerender = false;

export const GET: APIRoute = async () => {
  const url = (path: string) => absoluteUrl(`${REGION.base}${path}`);
  const cms = await loadCms();
  const { indexPosts, hasPage } = blogWith(cms);

  const pages = SERVICE_PAGES.filter((p) => !isNoindex(p.slug) && !p.parent);
  const posts = indexPosts.filter((p) => hasPage(p.slug)).slice(0, 20);

  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${REGION.valueProp ?? BRAND.valueProp}`,
    "",
    "## Pages",
    "",
    ...pages.map((p) => `- [${p.name}](${url(`/${p.slug}/`)}): ${p.summary}`),
    "",
    "## Blog",
    "",
    ...posts.map((p) => `- [${p.title}](${url(`/blog/${p.slug}/`)})`),
    "",
    "## Contact",
    "",
    `- Email: ${BRAND.contact.email}`,
    `- Phone: ${BRAND.contact.phones[0]?.number ?? ""}`,
  ];

  return new Response(`${lines.join("\n")}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
