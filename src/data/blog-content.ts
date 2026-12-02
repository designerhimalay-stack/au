// Full article content, imported from the live WordPress blogs by tools/blog/import.mjs.
// Build-time only (the article pages): never import this into a React island.

export type PostContent = {
  slug: string;
  /** The article on the live blog it was imported from. */
  source: string;
  title: string;
  date: string;
  modified: string;
  excerpt: string;
  words: number;
  minutes: number;
  toc: { id: string; text: string }[];
  faqs: { q: string; a: string }[];
  html: string;
};

import { REGION } from "@/brand/regions";
import { EMPTY_CMS, type CmsData } from "./cms";
import { toAuTerms } from "../../tools/region/au-terms.mjs";

const files = import.meta.glob<PostContent>("./blog/posts/*.json", { eager: true, import: "default" });
/** The AU build's trade terms, applied to the imported text (see src/data/blog.ts). */
const au = (s: string): string => (REGION.id === "au" ? toAuTerms(s) : s);

/** Imported copy links to articles and pages on the live WordPress site by its full domain.
 *  Make those site-relative, so no page HTML carries a hardcoded domain and every link follows
 *  SITE_URL when the site moves. External links (Microsoft, Gartner, ...) are left alone. */
const SITE_LINK = /https?:\/\/(?:www\.)?aptacloud\.com(?=[/"'?#\s]|$)/gi;
const siteLinks = (html: string): string => html.replace(SITE_LINK, "");

const imported: Record<string, PostContent> = Object.fromEntries(
  Object.values(files).map((p) => [p.slug, { ...p, excerpt: au(p.excerpt), html: siteLinks(au(p.html)), toc: p.toc.map((t) => ({ ...t, text: au(t.text) })), faqs: p.faqs.map((f) => ({ q: au(f.q), a: au(f.a) })) }]),
);

/** Article content for a request: the imported articles plus the admin's posts, which carry their own text
 *  (the regional spelling pass does not apply to them). */
export const postContentWith = (cms: CmsData): Record<string, PostContent> => ({
  ...imported,
  ...Object.fromEntries(
    cms.posts.map((p): [string, PostContent] => [
      p.slug,
      { slug: p.slug, source: "", title: p.title, date: p.date, modified: p.modified, excerpt: p.excerpt, words: p.words, minutes: p.minutes, toc: p.toc, faqs: p.faqs, html: siteLinks(p.html) },
    ]),
  ),
});

export const POST_CONTENT: Record<string, PostContent> = postContentWith(EMPTY_CMS);
