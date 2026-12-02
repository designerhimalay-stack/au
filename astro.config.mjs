// @ts-check
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";
import { usSpelling } from "./tools/region/spelling.mjs";
import { auTerms } from "./tools/region/au-terms.mjs";
import { siteOrigin } from "./tools/site-url.mjs";

// Touch screens keep :hover after a tap, so every hover rule only applies on
// devices that can really hover.
/** @type {import("postcss").Plugin} */
const hoverOnly = {
  postcssPlugin: "hover-only",
  OnceExit(root, { AtRule }) {
    root.walkRules(/:hover/, (rule) => {
      if (rule.parent?.type === "atrule" && /hover:\s*hover/.test(/** @type {import("postcss").AtRule} */ (rule.parent).params)) return;
      const hover = rule.selectors.filter((s) => s.includes(":hover"));
      const rest = rule.selectors.filter((s) => !s.includes(":hover"));
      const guarded = new AtRule({ name: "media", params: "(hover: hover)" });
      guarded.append(rule.clone({ selectors: hover }));
      rule.after(guarded);
      if (rest.length) rule.selectors = rest;
      else rule.remove();
    });
  },
};

// One codebase, four sites: region.json picks the region (us at the root,
// au / in / uae under their folders). See src/brand/regions.ts.
/** @type {"us" | "au" | "in" | "uae"} */
const fileRegion = JSON.parse(readFileSync(new URL("./region.json", import.meta.url), "utf8")).region;
// REGION=<us|au|in|uae> overrides region.json (used by `npm run build:all`); OUT_DIR sets the output folder.
const region = /** @type {"us" | "au" | "in" | "uae"} */ (process.env.REGION || fileRegion);
/** @type {Record<string, string>} */
const BASES = { us: "/", au: "/au", in: "/in", uae: "/uae" };
if (!(region in BASES)) throw new Error(`region.json: unknown region "${region}"`);

// Old WordPress URLs that differ from the new routes, per region, so indexed
// links keep working (static meta-refresh pages; the host can swap in 301s).
// India's and the UAE's live sites use the same URL scheme.
/** @type {Record<string, string>} */
const LEGACY_REGIONAL = {
  "/microsoft-365": "/services/microsoft/microsoft-365/",
  "/microsoft-teams": "/services/microsoft/teams/",
  "/identity-security": "/services/microsoft/identity-security/",
  "/microsoft-copilot": "/services/microsoft/copilot-studio/",
  "/microsoft-sharepoint": "/services/microsoft/sharepoint/",
  "/microsoft-dynamics-365": "/services/microsoft/microsoft-dynamics-365/",
  "/business-intelligence-visualization": "/data-visualization/",
  "/systems-re-engineering": "/application-re-engineering/",
  "/legacy-migration": "/legacy-application-migration/",
  "/legacy-modernization": "/application-modernization/",
  "/insurance": "/industry/insurance/",
  "/oil-gas": "/industry/oil-gas/",
  "/construction": "/industry/engineering-and-construction/construction/",
  "/blogs": "/blog/",
  "/blogs/2": "/blog/",
  "/blogs/3": "/blog/",
};
// The old India and UAE sites served posts at /<region>/blogs/<slug>/; the new sites
// serve /<region>/blog/<slug>/ (the CMS import keeps each slug). One entry per old post
// (crawled 2026-12-02), so every indexed post link lands on its article.
const LEGACY_POSTS = JSON.parse(readFileSync(new URL("./tools/region/legacy-blog-slugs.json", import.meta.url), "utf8"));
/** @param {string[]} slugs */
const postRedirects = (slugs) => Object.fromEntries(slugs.map((s) => [`/blogs/${s}`, `/blog/${s}/`]));
// The US site's old WordPress pages that have no page of their own (checked against
// aptacloud.com's page sitemap, 2026-12-01). Pages that repeat a service go to that
// service's page; hubs go to About or the home page; the industries outside the three
// verticals go to the home page. NetSuite (not offered) goes to the home page. The segment solution
// pages (/ai-consulting-for-insurance/ and the rest) are built: regional/us-pages.ts.
/** @type {Record<string, string>} */
const LEGACY_US = {
  "/microsoft-365-consulting-usa": "/services/microsoft/microsoft-365/",
  "/microsoft-sharepoint-usa": "/services/microsoft/sharepoint/",
  "/managed-24x7-azure-cloud-support": "/azure-managed-services/",
  "/capabilities": "/azure-hosting/",
  "/capabilities/azure": "/azure-hosting/",
  "/capabilities/aws": "/aws-managed-services/",
  "/capabilities/google-cloud": "/azure-migration/",
  "/services/infrastructure/cloud-hosting": "/azure-hosting/",
  "/services/infrastructure/cloud-implementation": "/azure-implementation/",
  "/services/infrastructure/cloud-migration": "/azure-migration/",
  "/services/infrastructure/cloud-security": "/azure-security/",
  "/services/infrastructure/cost-optimization": "/azure-optimization/",
  "/services/infrastructure/managed-cloud": "/azure-managed-services/",
  "/services": "/",
  "/industry": "/",
  "/company": "/about-us/",
  "/why-choose-us": "/about-us/",
  "/contact": "/#contact",
  // NetSuite is not offered, so its old URLs go to the home page rather than a 404: the
  // owner's redirect sheet (Dec 2026) sends them home, which keeps inbound links working.
  "/netsuite": "/",
  "/netsuite/for-small-businesses": "/",
  "/netsuite/implementation": "/",
  "/netsuite/integration": "/",
  "/netsuite/migration": "/",
  "/netsuite/support": "/",
  "/industry/banking": "/",
  "/industry/financial-services": "/",
  "/industry/healthcare": "/",
  "/industry/manufacturing": "/",
  "/industry/medical-devices": "/",
  "/industry/pharmaceuticals": "/",
  // Linked from inside old pages and posts but not in the sitemap (crawl of every
  // live page, 2026-12-02).
  "/privacy-policy": "/privacy/",
  "/services/microsoft": "/",
  "/services/microsoft/azure-hosting": "/azure-hosting/",
  "/contact-us": "/#contact",
  "/microsoft-dynamics-365": "/services/microsoft/microsoft-dynamics-365/",
  "/industries/construction": "/industry/engineering-and-construction/construction/",
  // Events moved from /event/<slug>/ to /events/<slug>/ (same slugs, from the admin).
  // The 2025 healthcare conference is outside the three verticals and was not carried over.
  "/event": "/events/",
  "/event/connected-claims-usa-2026": "/events/connected-claims-usa-2026/",
  "/event/insurtech-america": "/events/insurtech-america/",
  "/event/midsize-enterprise-summit": "/events/midsize-enterprise-summit/",
  "/event/ai-in-oil-gas": "/events/ai-in-oil-gas/",
  "/event/convergence-ai-dallas": "/events/convergence-ai-dallas/",
  "/event/healthcon-2025-shaping-the-future-of-healthcare-innovation": "/events/",
  "/blog/event_listing_category/business-professional": "/events/",
  "/blog/event_listing_type/conference": "/events/",
  // The white paper has no page of its own on the new site; its list does.
  "/whitepaper/reducing-cloud-expenditure-with-cost-effective-azure-solutions": "/whitepaper/",
  // The old blog list's numbered pages (/blog/2/ to /blog/21/, with room to spare): the
  // new list is one page with filters (checked on the live deploy, 2026-12-02).
  ...Object.fromEntries(Array.from({ length: 29 }, (_, i) => [`/blog/${i + 2}`, "/blog/"])),
};
/** @type {Record<string, Record<string, string>>} */
const LEGACY = {
  us: LEGACY_US,
  in: { ...LEGACY_REGIONAL, ...postRedirects(LEGACY_POSTS.in) },
  uae: {
    ...LEGACY_REGIONAL,
    ...postRedirects(LEGACY_POSTS.uae),
    "/blogs/hello-world": "/blog/",
    // An India post the old UAE site carried under a cut-off slug; not imported to the UAE blog.
    "/blogs/microsoft-dynamics-365-business-central-in-india-u": "/blog/",
  },
};
const base = BASES[region].replace(/\/$/, "");
const redirects = Object.fromEntries(Object.entries(LEGACY[region] ?? {}).map(([from, to]) => [from, `${base}${to}`]));

export default defineConfig({
  // The public origin for canonicals, hreflang, sitemaps and social previews. Read from SITE_URL
  // (src/lib/site-url.ts); no domain is hardcoded here. US is at /, the others at /au/, /in/, /uae/.
  site: siteOrigin(),
  base: BASES[region],
  // Static pages, plus a small server for the pages that list the admin's content (blog, events, white
  // papers, sitemaps): those are rendered per request from Postgres. `npm start` mounts it (tools/serve-dist.mjs).
  output: "static",
  adapter: node({ mode: "middleware" }),
  session: false,
  outDir: process.env.OUT_DIR || "dist",
  redirects,
  integrations: [react()],
  vite: {
    define: { "process.env.REGION": JSON.stringify(region), __BUILT_AT__: JSON.stringify(new Date().toISOString().slice(0, 10)) },
    ssr: { external: ["pg", "pg-native"] },
    plugins: [tailwindcss(), ...(region === "us" ? [usSpelling()] : []), ...(region === "au" ? [auTerms()] : [])],
    css: { postcss: { plugins: [hoverOnly] } },
  },
});
