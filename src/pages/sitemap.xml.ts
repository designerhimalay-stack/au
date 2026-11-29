// The live sites send /sitemap.xml to /sitemap_index.xml; so does this one.
import type { APIRoute } from "astro";

export const prerender = false;

export const GET: APIRoute = ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return new Response(null, { status: 301, headers: { Location: new URL(`${base}/sitemap_index.xml`, site).pathname } });
};
