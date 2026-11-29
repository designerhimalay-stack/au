/* The four AptaCloud sites. Every piece of content, every editor and every API key is
   tied to one or more of these. Keep the ids and base paths in step with
   src/brand/regions.ts and tools/build-all.mjs. */

export const REGION_IDS = ["us", "au", "in", "uae"] as const;
export type RegionId = (typeof REGION_IDS)[number];

export interface RegionMeta {
  id: RegionId;
  /** Short code shown on badges. */
  code: string;
  label: string;
  /** Flag file in public/images/flags (served by the public site). */
  flag: string;
  /** URL base path of the region's site ("" for the root site). */
  base: string;
  lang: string;
}

export const REGIONS: readonly RegionMeta[] = [
  { id: "us", code: "US", label: "United States", flag: "us", base: "", lang: "en-US" },
  { id: "au", code: "AU", label: "Australia", flag: "au", base: "/au", lang: "en-AU" },
  { id: "in", code: "IN", label: "India", flag: "in", base: "/in", lang: "en-IN" },
  { id: "uae", code: "UAE", label: "United Arab Emirates", flag: "ae", base: "/uae", lang: "en-AE" },
];

const BY_ID = new Map(REGIONS.map((region) => [region.id, region]));

export const isRegion = (value: unknown): value is RegionId =>
  typeof value === "string" && BY_ID.has(value as RegionId);

export const regionMeta = (id: RegionId): RegionMeta => BY_ID.get(id)!;

export const regionLabel = (id: string): string => (isRegion(id) ? regionMeta(id).label : id);

/** Valid, de-duplicated region ids in canonical order. Unknown values are dropped. */
export const cleanRegions = (values: Iterable<unknown>): RegionId[] => {
  const seen = new Set<RegionId>();
  for (const value of values) {
    const id = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (isRegion(id)) seen.add(id);
  }
  return REGION_IDS.filter((id) => seen.has(id));
};

/** Public path of a published entry, relative to the domain root. */
export const publicPath = (region: RegionId, kind: string, slug: string): string => {
  const base = regionMeta(region).base;
  if (kind === "blog") return `${base}/blog/${slug}/`;
  if (kind === "event") return `${base}/events/${slug}/`;
  return `${base}/whitepaper/`;
};
