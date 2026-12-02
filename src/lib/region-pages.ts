// Which regions a path really answers in, for hreflang. A page is listed only where it exists:
// region-only service pages, region-specific blog posts and events, and the events and white
// papers list pages, which answer only where that content exists. Anything unknown is self-only,
// so an alternate never points at a 404. Every region computes this from the same data, so the
// hreflang sets are reciprocal.
import type { RegionId } from "@/brand/regions";
import { IN_POSTS, POSTS, UAE_POSTS } from "@/data/blog";
import { cmsSlugRegions } from "@/data/cms-live";
import { isNoindexFor, servicePagesFor } from "@/data/services";

/** Every region, in the order the switcher uses. */
export const ALL_REGIONS: RegionId[] = ["us", "in", "au", "uae"];

/** AU has no blog of its own: it shows the shared (US) posts, like the build does. */
const staticPosts: Record<RegionId, Set<string>> = {
  us: new Set(POSTS.map((p) => p.slug)),
  au: new Set(POSTS.map((p) => p.slug)),
  in: new Set(IN_POSTS.map((p) => p.slug)),
  uae: new Set(UAE_POSTS.map((p) => p.slug)),
};

const withAny = (cms: Map<string, Set<RegionId>>, prefix: string) =>
  ALL_REGIONS.filter((id) => [...cms.entries()].some(([key, regions]) => key.startsWith(prefix) && regions.has(id)));

export async function regionsForPath(pathname: string): Promise<RegionId[]> {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/" || path === "/privacy") return ALL_REGIONS;

  const cms = await cmsSlugRegions();

  const post = /^\/blog\/([^/]+)$/.exec(path);
  if (post) {
    const slug = post[1];
    return ALL_REGIONS.filter((id) => staticPosts[id].has(slug) || cms.get(`blog:${slug}`)?.has(id));
  }

  const event = /^\/events\/([^/]+)$/.exec(path);
  if (event) {
    const regions = cms.get(`event:${event[1]}`);
    return regions ? ALL_REGIONS.filter((id) => regions.has(id)) : [];
  }

  const slug = path.slice(1);
  if (slug === "events") return withAny(cms, "event:");
  if (slug === "whitepaper") return withAny(cms, "whitepaper:");

  // Service and company pages: the registry says which regions build them, and a noindex page is
  // left out (it should not be advertised as an alternate).
  return ALL_REGIONS.filter((id) => servicePagesFor(id).some((p) => p.slug === slug && !isNoindexFor(id, slug)));
}
