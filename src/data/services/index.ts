// Service pages registry: every page, in nav order, plus lookups.

import { asset } from "@/brand/brand";
import { AI_PAGES } from "./ai";
import { APPMOD_PAGES } from "./appmod";
import { DATA_PAGES } from "./data";
import { EXTRAS } from "./extras";
import { DEFAULT_STATS, LAYOUTS } from "./layouts";
import { AZURE_PAGES, MS_PAGES } from "./microsoft";
import { AWS_PAGES } from "./aws";
import { INDUSTRY_PAGES } from "./industries";
import { COMPANY_PAGES } from "./company";
import { MS_EXTRAS } from "./microsoft-extras";
import { CATEGORIES } from "./shared";
import { REGIONAL_PAGES } from "./regional";
import { IN_ONLY_LAYOUTS, IN_ONLY_PAGES } from "./regional/in-pages";
import { REGION, local, type RegionId } from "@/brand/regions";
import { UAE_ONLY_LAYOUTS, UAE_ONLY_PAGES } from "./regional/uae-pages";
import { US_ONLY_LAYOUTS, US_ONLY_PAGES } from "./regional/us-pages";
import type { Block, CategoryId, ServicePage } from "./types";
import type { RegionalSection } from "./regional/types";

import { regionPhotos } from "./region-photos";

// Region-only pages (e.g. India's Fabric, Business Central, Healthcare) build on their region's site only.
const ALL_PAGES: ServicePage[] = [
  ...AI_PAGES, ...DATA_PAGES, ...APPMOD_PAGES, ...MS_PAGES, ...AZURE_PAGES, ...AWS_PAGES, ...INDUSTRY_PAGES, ...COMPANY_PAGES, ...IN_ONLY_PAGES, ...UAE_ONLY_PAGES, ...US_ONLY_PAGES,
];

/** The pages a region builds, unfiltered by this build's region (used for hreflang: does this page
 *  exist in that region?). Region-only pages declare `regions`; shared pages have none. */
export const servicePagesFor = (regionId: RegionId): ServicePage[] => ALL_PAGES.filter((p) => !p.regions || p.regions.includes(regionId));

export const SERVICE_PAGES: ServicePage[] = servicePagesFor(REGION.id).map(regionPhotos);
// India and the UAE share some region-only slugs, so the layouts are picked per region.
const ALL_LAYOUTS = { ...LAYOUTS, ...local({ us: US_ONLY_LAYOUTS, au: {}, in: IN_ONLY_LAYOUTS, uae: UAE_ONLY_LAYOUTS }) };

export { serviceHref } from "./href";

/** Pages built but kept out of search (noindex, left out of the sitemap). India: the 11 US
 *  insurance, oil and gas, and construction segment pages, which its menu does not link
 *  (client P0, 2026-11-20). */
export const isNoindexFor = (regionId: RegionId, slug: string) => regionId === "in" && /^industry\/[^/]+\/[^/]+$/.test(slug);

/** This build's region. */
export const isNoindex = (slug: string) => isNoindexFor(REGION.id, slug);

/** A category's own pages (solution pages that sit under a parent page are left out). */
export const pagesIn = (category: CategoryId) => SERVICE_PAGES.filter((p) => p.category === category && !p.parent);

/** "for India" / "for the UAE": what a regional build adds to a shared page's title. */
const REGION_TITLE = local({ us: "", au: "", in: "for India", uae: "for the UAE" });

/** A shared title with this build's region named, so the US, India and UAE pages do not
 *  share one <title>. Only used when the region has no SEO copy of its own. */
function regionalTitle(title: string): string {
  const add = REGION_TITLE;
  if (!add || /\b(India|UAE|United Arab Emirates)\b/.test(title)) return title;
  return title.replace(/\s*\|\s*AptaCloud\s*$/i, ` ${add} | AptaCloud`).replace(/^(?!.*\|).*$/, `${title} ${add}`);
}

/** A shared page with this region's SEO, hero, and FAQ copy applied. */
function regional(page: ServicePage): ServicePage {
  const o = REGIONAL_PAGES[page.slug];
  if (!o) {
    // No regional SEO copy: name the region in the title so it is not a duplicate.
    return REGION.id === "us" || REGION.id === "au" ? page : { ...page, seo: { ...page.seo, title: regionalTitle(page.seo.title) } };
  }
  return { ...page, seo: o.seo ?? page.seo, hero: { ...page.hero, ...o.hero }, faqs: o.faqs ?? page.faqs };
}

/** Places a region's own sections into the shared block list, by section id.
 *  A regional block whose id the shared page already uses replaces that block in place. */
function withRegional(blocks: Block[], insert: RegionalSection[] | undefined, slug: string): Block[] {
  if (!insert) return blocks;
  const out = [...blocks];
  for (const s of insert) {
    const own = "id" in s.block ? s.block.id : undefined;
    const same = own ? out.findIndex((b) => "id" in b && b.id === own) : -1;
    if (same >= 0) {
      out[same] = regionPhotos(s.block);
      continue;
    }
    const ref = "before" in s ? s.before : s.after;
    const at = out.findIndex((b) => "id" in b && b.id === ref);
    if (at < 0) throw new Error(`${slug}: regional section anchor "${ref}" not found`);
    out.splice("before" in s ? at : at + 1, 0, regionPhotos(s.block));
  }
  return out;
}

export function getService(slug: string) {
  const shared = SERVICE_PAGES.find((p) => p.slug === slug);
  if (!shared) throw new Error(`Unknown service page: ${slug}`);
  const page = regional(shared);
  const extras = EXTRAS[slug] ?? MS_EXTRAS[slug] ?? { sections: ["pains", "services", "process", "industries", "why"] };
  // Related: up to three pages from the same category, the ones that follow this page.
  // An industry hub lists every segment page of its vertical instead.
  const group = pagesIn(page.category);
  const at = group.findIndex((p) => p.slug === slug);
  // A solution page: its parent first, then the parent's other solution pages, then the parent's siblings.
  const family = page.parent
    ? [SERVICE_PAGES.find((p) => p.slug === page.parent)!, ...SERVICE_PAGES.filter((p) => p.parent === page.parent && p.slug !== slug), ...group.filter((p) => p.slug !== page.parent)]
        .filter(Boolean)
        .slice(0, 3)
    : null;
  // A page with solution pages under it lists those first.
  const children = SERVICE_PAGES.filter((p) => p.parent === slug);
  const siblings = family
    ? family
    : children.length && !page.relatedCategory
    ? [...children, ...[1, 2, 3].map((k) => group[(at + k) % group.length])].filter((p, i, a) => p.slug !== slug && a.indexOf(p) === i).slice(0, 3)
    : page.relatedCategory
    ? pagesIn(page.relatedCategory)
    : [1, 2, 3].map((k) => group[(at + k) % group.length]).filter((p, i, a) => p.slug !== slug && a.indexOf(p) === i);
  const relatedIn = CATEGORIES[page.relatedCategory ?? page.category];
  // A region's FAQs replace the layout's too (the page renders layout FAQs first).
  const base = ALL_LAYOUTS[slug] && regionPhotos(ALL_LAYOUTS[slug]);
  const o = REGIONAL_PAGES[slug];
  const layout = base && (o?.faqs || o?.insert) ? { ...base, faqs: o.faqs ?? base.faqs, blocks: withRegional(base.blocks, o.insert, slug) } : base;
  return { page, extras, layout, stats: layout?.stats ?? DEFAULT_STATS, category: CATEGORIES[page.category], relatedIn, siblings };
}

export { CATEGORIES };
export type { ServicePage };
