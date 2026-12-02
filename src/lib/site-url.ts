// Re-export of the one implementation (tools/site-url.mjs), so the site code and astro.config.mjs
// cannot drift apart. Every absolute URL the site emits is built from SITE_URL; see that file.
export { SITE_URL_FALLBACK, siteOrigin, siteUrlSet, absoluteUrl } from "../../tools/site-url.mjs";
