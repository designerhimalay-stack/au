// Which optional menu links this region has content for. The menu is part of every page, which are built ahead of
// time, so it asks here (once per page load) instead of knowing the admin's content at build time.
import type { APIRoute } from "astro";
import { loadCms } from "../data/cms-live";

export const prerender = false;

export const GET: APIRoute = async () => {
  const cms = await loadCms();
  return new Response(JSON.stringify({ events: cms.events.length > 0, papers: cms.papers.length > 0 }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=30" },
  });
};
