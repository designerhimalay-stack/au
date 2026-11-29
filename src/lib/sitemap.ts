// XML helpers for the sitemaps (src/pages/*sitemap*.xml.ts), shaped like the live sites' Yoast sitemaps:
// an index at /sitemap_index.xml listing post, page and event sitemaps. All of them are rendered per
// request, so new blog posts and events show up the moment they are saved in the admin.

export type SitemapUrl = { loc: string; lastmod?: string; priority?: string; image?: string };

const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const respond = (body: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" },
  });

export const urlset = (urls: SitemapUrl[]) =>
  respond(
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls
      .map(
        (u) =>
          `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}${u.priority ? `<priority>${u.priority}</priority>` : ""}${u.image ? `<image:image><image:loc>${esc(u.image)}</image:loc></image:image>` : ""}</url>`,
      )
      .join("\n")}\n</urlset>`,
  );

export const sitemapIndex = (items: { loc: string; lastmod?: string }[]) =>
  respond(
    `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items
      .map((i) => `  <sitemap><loc>${esc(i.loc)}</loc>${i.lastmod ? `<lastmod>${i.lastmod}</lastmod>` : ""}</sitemap>`)
      .join("\n")}\n</sitemapindex>`,
  );

/** The latest of some yyyy-mm-dd dates. */
export const newest = (dates: (string | undefined)[], fallback: string) => dates.filter(Boolean).sort().pop() ?? fallback;
