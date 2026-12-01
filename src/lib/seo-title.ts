/**
 * Title length for the blog, events and author pages.
 *
 * The brand suffix is a nicety; the post's own title carries the phrases people search
 * for. An SEO audit found 217 titles over 70 characters, every one of them a long post
 * title that had " | AptaCloud Blog" (17 characters) appended to it.
 *
 * So the suffix is dropped, in a fixed order, as soon as it would push the <title> past
 * a length Google shows in full. Nothing is ever truncated: a title is left exactly as
 * authored rather than cut mid-phrase, because the cut tail is usually the phrase that
 * matters.
 */

/** Google shows roughly 60 characters of a title; past this the brand suffix is dropped. */
export const TITLE_MAX = 60;

/**
 * The richest of these that fits `max`:
 *   "title | Brand Section", "title | Brand", "title".
 * A title already longer than `max` is returned unchanged (never truncated).
 */
export function titledWithin(
  title: string,
  brand: string,
  section: string,
  max: number = TITLE_MAX,
): string {
  const t = title.trim();
  const candidates = [`${t} | ${brand} ${section}`, `${t} | ${brand}`, t];
  return candidates.find((c) => c.length <= max) ?? t;
}
