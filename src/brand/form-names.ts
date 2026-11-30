// The name each contact form reports as `form-name`, matching the form names on the live WordPress sites
// (Contact Form 7's hidden `form-name` field) so lead routing and reports keep working after the switch.
// The table is src/data/form-names.json: one block per region, keyed by page slug ("" is the home page).
import table from "@/data/form-names.json";
import { REGION } from "@/brand/regions";

type RegionForms = { default: string; blogPost: string; event: string; pages: Record<string, string> };
const forms = (table as Record<string, RegionForms>)[REGION.id];

/** The form name for a page slug (no leading or trailing slash; "" for home); unknown pages get the region default. */
export function formNameFor(slug = ""): string {
  return forms.pages[slug] ?? forms.default;
}

export const BLOG_POST_FORM = forms.blogPost;
export const EVENT_FORM = forms.event;
