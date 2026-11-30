// Which regional site suits a visitor. Used by the "we have a local website" suggestion (RegionSuggest.tsx).
import type { RegionId } from "./regions";

/** Visitor country (ISO 3166-1 alpha-2) -> the regional site built for it. Add a country here to point it at a region. */
export const COUNTRY_REGION: Record<string, RegionId> = { US: "us", IN: "in", AE: "uae", AU: "au" };

/**
 * The region to suggest, or null to stay quiet.
 * - A country with its own site: suggest it when the visitor is on another region's site.
 * - Any other country: the global (US) site is the default, so only visitors on a regional site get it suggested.
 */
export function suggestRegion(country: string | null, current: RegionId, available: RegionId[]): RegionId | null {
  if (!country) return null;
  const local = COUNTRY_REGION[country.toUpperCase()];
  if (local && available.includes(local)) return local === current ? null : local;
  return current !== "us" && available.includes("us") ? "us" : null;
}

/** Best guess of the visitor's country from the browser time zone, for when the server could not tell (no geo header). */
export function countryFromTimeZone(tz: string | undefined): string | null {
  if (!tz) return null;
  if (tz === "Asia/Kolkata" || tz === "Asia/Calcutta") return "IN";
  if (tz === "Asia/Dubai") return "AE";
  if (tz.startsWith("Australia/")) return "AU";
  if (/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Boise|Detroit|Adak|Menominee|Indiana\/|Kentucky\/|North_Dakota\/)|Pacific\/Honolulu|US\/)/.test(tz)) return "US";
  return null;
}
