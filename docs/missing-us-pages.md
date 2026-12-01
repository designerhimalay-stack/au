# Missing US pages: found, built, and redirected (2026-12-01)

## What happened

The client found two old aptacloud.com pages with no page on the new US site
(`/industry/oil-gas/major-operators/` and `/insurance-pas-modernization/`).
A check of the live page sitemap (`aptacloud.com/page-sitemap.xml`, 108 pages)
against the US build found **57** old pages with neither a page nor a redirect.

Why they were missed:

- The page list was built from the live **menu**, not the sitemap. Pages linked
  only from inside other pages (each segment page's two "Deep dive" cards) were
  never on it.
- The US site reused the AU page list. India and the UAE were each compared
  page by page with their own live site; the US was not.
- The US had no redirect map (only India and the UAE did), so every old URL
  without a page returned a 404.
- Major Operators existed but was taken off the menu by client item A22
  (2026-11-20); that link is restored.

## Built (27 pages, US only)

Each is rebuilt from its own live page, sections in live order, copy to the
brand guidelines, case studies as "Typical engagement" (no figures or client
names), testimonials and client logos left out, two photos of its own (none
repeats any other page). Code: `src/data/services/regional/us/`.

| Parent page | Solution pages |
|---|---|
| Carriers | `/ai-consulting-for-insurance/`, `/insurance-pas-modernization/`, `/modernization-for-life-insurance-companies/` |
| MGAs | `/ai-consulting-managing-general-agents/`, `/modernization-managing-general-agents/` |
| TPAs | `/ai-consulting-third-party-adjusters/`, `/modernization-third-party-adjusters/` |
| Independent agents | `/ai-consulting-independent-agents/`, `/ams-implementation-independent-agents/` |
| Major operators | `/data-and-bi-solutions-for-oil-and-gas/`, `/eam-and-scada-integration/` |
| Drilling & well services | `/ai-consulting-drilling-well-services/`, `/data-and-bi-drilling-and-well-services/` |
| Pipeline maintenance | `/ai-consulting-pipeline-maintenance/`, `/data-and-bi-pipeline-maintenance/` |
| Refining & distribution | `/ai-consulting-for-oil-and-gas-refining-and-distribution/`, `/system-integration-solutions-for-oil-and-gas-refining-and-distribution/` |
| Construction | `/dynamics-365-construction-delivery-services/`, `/system-integration-for-construction/` |
| Engineering & design | `/dynamics-365-engineering-and-design/`, `/data-and-bi-for-engineering-and-design/` |
| Field services | `/modernization-field-services/`, `/system-integration-field-services/` |
| Dynamics 365 | `/managed-24x7-microsoft-dynamics-365-support/` |
| SharePoint | `/managed-24x7-microsoft-sharepoint-support/` |
| (Data) | `/microsoft-fabric/` |
| (Azure) | `/services/architecture-review/` |

Linking: each segment page's "Deep dive" cards now link to its two solution
pages on the US site (as the live site did); each solution page's related
cards start with its parent, and each parent's related cards start with its
solution pages.

## Redirected (30, permanent 301 from the server)

| Old URL | Goes to | Why |
|---|---|---|
| `/microsoft-365-consulting-usa/` | `/services/microsoft/microsoft-365/` | Same service |
| `/microsoft-sharepoint-usa/` | `/services/microsoft/sharepoint/` | Same service |
| `/managed-24x7-azure-cloud-support/` | `/azure-managed-services/` | Same plans and service |
| `/capabilities/`, `/capabilities/azure/` | `/azure-hosting/` | Overview of existing pages |
| `/capabilities/aws/` | `/aws-managed-services/` | Same service |
| `/capabilities/google-cloud/` | `/azure-migration/` | Google Cloud is named only for migration |
| `/services/infrastructure/*` (6) | matching Azure page | Same services |
| `/services/`, `/industry/` | `/` | Thin hubs |
| `/company/`, `/why-choose-us/` | `/about-us/` | Thin hubs |
| `/contact/` | `/#contact` | Contact form |
| `/industry/banking/`, `financial-services`, `healthcare`, `manufacturing`, `medical-devices`, `pharmaceuticals` | `/` | Outside the three verticals |

Map: `LEGACY_US` in `astro.config.mjs`.

**NetSuite** (`/netsuite/` and its 5 sub-pages) is not offered, so those URLs
have no redirect and answer 404, which lets search engines drop them (owner
decision, 2026-12-02).

## Second pass: every old URL, all regions (2026-12-02)

The sitemaps are not the whole site, so a crawler (scratchpad `crawl.mjs`) read
every sitemap of the US, India, and UAE sites (AU has no live site), then fetched
every page and followed every internal link: 518 URLs, 401 of them live pages
once WordPress internals (wp-json, ElementsKit menu templates, xmlrpc) are set
aside. Each was requested from the new production build (`build:all` +
`tools/serve-dist.mjs`) with redirects followed to the end.

Result: **0 failures.** 178 answer with their own page, 76 redirect to a page,
and 147 are blog posts, events, and the white paper, which the new site renders
from the admin database (132 US, 14 India, 1 UAE; see item 2 below).

Found and fixed in this pass:

- **Business Central landing page** `/lp/microsoft-dynamics-365-business-central/`
  (linked from the blog, not in any sitemap): rebuilt at the same URL, US only.
  Microsoft's licence prices on the old page are out of date, so the licence
  table quotes them on request.
- **India and UAE posts** were at `/<region>/blogs/<slug>/`; the new sites use
  `/<region>/blog/<slug>/`. One redirect per post (India 23, UAE 4, listed in
  `tools/region/legacy-blog-slugs.json`), plus blog pagination and the UAE
  "hello world" sample post.
- **Events** were at `/event/<slug>/`; now `/events/<slug>/`. Redirected for the
  five events the admin carries; the 2025 healthcare conference (outside the
  verticals) and the event category pages go to `/events/`.
- **White paper** `/whitepaper/<slug>/` has no page of its own on the new site:
  redirected to `/whitepaper/`.
- **Links inside old pages and posts**: `/privacy-policy/`, `/services/microsoft/`,
  `/services/microsoft/azure-hosting/`, and three links that were already broken
  on the old site (`/contact-us/`, `/microsoft-dynamics-365/`,
  `/industries/construction/`) now redirect to the right pages.

## For the client to confirm

1. **Support plan prices.** The live Dynamics 365 and SharePoint support pages
   list prices (from $3,600 a year; extra hours $35 to $38). They are not on
   the approved list, so the new pages show the plan tiers and hours with
   "Quoted on request". Confirm to publish the live prices.
2. **Blog posts, events, white paper.** 147 old URLs (US 132, India 14, UAE 1)
   are served from the admin database. Their URLs and redirects are in place;
   they show once `npm run cms:import -- --apply` has run on Railway (see
   docs/ADMIN.md). Confirm it has, then spot-check a few old post URLs.
3. **Out-of-vertical industries** go to the home page. Say if any should go
   elsewhere.

## Keeping it from happening again

Before each release, compare the live sitemap with the build: every old URL
needs a page or a redirect.
