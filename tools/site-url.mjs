// The one place the site's public origin is decided. Plain ESM so both astro.config.mjs and the
// site code (src/lib/site-url.ts re-exports this) read the same value. Every absolute URL the
// site emits (sitemaps, canonical, og:url, hreflang, robots.txt, JSON-LD) is built from SITE_URL,
// so a deploy to another domain needs no code change. Unset, it falls back to the Railway deploy,
// so a local build never claims to be production. Documented in .env.example and the README.

/** Used when SITE_URL is not set (local builds, previews). */
export const SITE_URL_FALLBACK = "https://ac-website-production-c3eb1b43.up.railway.app";

/** SITE_URL as a bare origin: scheme and host, no trailing slash, no path. */
export function siteOrigin() {
  const raw = (typeof process !== "undefined" ? process.env?.SITE_URL : undefined)?.trim();
  const value = raw || SITE_URL_FALLBACK;
  try {
    // A bare host ("example.com") is accepted; anything else needs its scheme.
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
    return url.origin;
  } catch {
    return SITE_URL_FALLBACK;
  }
}

/** True only when SITE_URL is set, i.e. a real deploy. Local builds leave it blank, so
 *  production-only integrations (GTM, the booking widget) stay off there. */
export function siteUrlSet() {
  const raw = (typeof process !== "undefined" ? process.env?.SITE_URL : undefined)?.trim();
  return Boolean(raw);
}

/** An absolute URL for a root-relative path, built from SITE_URL. */
export const absoluteUrl = (path) => new URL(path, siteOrigin()).href;
