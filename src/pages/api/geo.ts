// The visitor's country, from the geo header the CDN in front of the site adds (Cloudflare's CF-IPCountry; the others
// cover Vercel, CloudFront and similar). Pages are built ahead of time and cached, so the region suggestion asks here
// once per visit. Without a header the answer is null and the browser falls back to its time zone.
import type { APIRoute } from "astro";

export const prerender = false;

const HEADERS = ["cf-ipcountry", "x-vercel-ip-country", "cloudfront-viewer-country", "x-appengine-country", "x-country-code"];

export const GET: APIRoute = ({ request }) => {
  let country: string | null = null;
  for (const name of HEADERS) {
    const v = request.headers.get(name)?.trim().toUpperCase();
    // XX = unknown, T1 = Tor
    if (v && /^[A-Z]{2}$/.test(v) && v !== "XX" && v !== "T1") {
      country = v;
      break;
    }
  }
  return new Response(JSON.stringify({ country }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });
};
