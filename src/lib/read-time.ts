/** Reading time for an article, from its HTML.
 *
 *  Same arithmetic as the jg-website blog (src/cms/text.ts): strip the tags,
 *  count whitespace-separated words, 200 words a minute, never less than one.
 *  Computed at request time from the article the page actually renders, so an
 *  edited post never keeps a stale number.
 */
export const READ_WORDS_PER_MINUTE = 200;

export const readMinutes = (html: string): number => {
  const words = html
    .replace(/<[^>]+>/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / READ_WORDS_PER_MINUTE));
};

/** "5 min read" - the label the article hero and the blog cards both use. */
export const readTimeLabel = (minutes: number): string => `${minutes} min read`;
