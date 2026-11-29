// robots.txt: allow everything and point to the sitemaps. Crawlers only read the domain root, so the US
// site (at /) lists every region's sitemap index; the others list their own.
import type { APIRoute } from "astro";
import { REGION } from "../brand/regions";

export const GET: APIRoute = ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const folders = REGION.id === "us" ? ["", "/au", "/in", "/uae"] : [base];
  const sitemaps = folders.map((folder) => `Sitemap: ${new URL(`${folder}/sitemap_index.xml`, site).href}`).join("\n");
  return new Response(`User-agent: *\nAllow: /\n\n${sitemaps}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
