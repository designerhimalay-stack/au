// The live sites send /sitemap.xml to /sitemap_index.xml; so does this one (region-relative).
import type { APIRoute } from "astro";
import { REGION } from "../brand/regions";

export const prerender = false;

export const GET: APIRoute = () =>
  new Response(null, { status: 301, headers: { Location: `${REGION.base}/sitemap_index.xml` } });
