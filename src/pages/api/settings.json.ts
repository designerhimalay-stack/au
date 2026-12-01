// Public, read-only settings the contact form needs before the visitor submits (this
// region's four field-requirement toggles). Only booleans go out; the generic domain list
// itself never leaves the server, so a visitor's browser never sees it.
import type { APIRoute } from "astro";
import { siteSettings } from "@/data/site-settings";

export const prerender = false;

export const GET: APIRoute = async () => {
  const flags = await siteSettings();
  return new Response(JSON.stringify(flags), {
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });
};
