import type { UserRow } from "@/cms/db";
import { cleanRegions, isRegion, REGION_IDS, type RegionId } from "@/cms/regions";

/* Who may touch which region.
   - admin: every region.
   - contributor: only the regions listed on their account.
   The "working in" scope is a convenience on top: it narrows lists and the dashboard to
   one region (or all the person may reach) and is remembered in a cookie. */

export const SCOPE_COOKIE = "cms_region";

export const allowedRegions = (user: Pick<UserRow, "role" | "regions">): RegionId[] =>
  user.role === "admin" ? [...REGION_IDS] : cleanRegions(user.regions);

export const canUseRegion = (user: Pick<UserRow, "role" | "regions">, region: RegionId): boolean =>
  allowedRegions(user).includes(region);

/** An entry is visible when it is mapped to at least one region the person may reach. */
export const canSeeEntry = (user: Pick<UserRow, "role" | "regions">, entryRegions: RegionId[]): boolean => {
  if (user.role === "admin") return true;
  const allowed = allowedRegions(user);
  return entryRegions.some((region) => allowed.includes(region));
};

/** Admins may delete anything. Others only entries that live wholly inside their regions. */
export const canDeleteEntry = (user: Pick<UserRow, "role" | "regions">, entryRegions: RegionId[]): boolean => {
  if (user.role === "admin") return true;
  const allowed = allowedRegions(user);
  return entryRegions.length > 0 && entryRegions.every((region) => allowed.includes(region));
};

/** New region list after an edit: regions outside the editor's reach stay as they were. */
export const mergeRegions = (existing: RegionId[], submitted: RegionId[], allowed: RegionId[]): RegionId[] => {
  const kept = existing.filter((region) => !allowed.includes(region));
  const chosen = submitted.filter((region) => allowed.includes(region));
  return cleanRegions([...kept, ...chosen]);
};

interface CookieReader {
  get(name: string): { value?: string } | undefined;
}

export interface Scope {
  /** The single region picked in the switcher, or null for "all my regions". */
  selected: RegionId | null;
  /** Regions to filter by. */
  regions: RegionId[];
  /** Everything the person may reach (what the switcher offers). */
  allowed: RegionId[];
}

export const currentScope = (cookies: CookieReader, user: Pick<UserRow, "role" | "regions">): Scope => {
  const allowed = allowedRegions(user);
  const raw = cookies.get(SCOPE_COOKIE)?.value;
  const selected = raw && isRegion(raw) && allowed.includes(raw) ? raw : null;
  return { selected, regions: selected ? [selected] : allowed, allowed };
};

/** Regions to pre-tick on a new entry: the one being worked in, or the only one the person has. Never "everything":
    publishing to every country site should be a deliberate choice. */
export const defaultRegions = (scope: Scope): RegionId[] =>
  scope.selected ? [scope.selected] : scope.allowed.length === 1 ? scope.allowed : [];
