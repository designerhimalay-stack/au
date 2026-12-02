// The date shown beside a comment.
//
// Pinned to the post's region time zone on purpose. A post page is rendered on the server and
// then hydrated in the visitor's browser, and an unpinned `toLocaleDateString` formats in each
// environment's own time zone: the server (UTC on Railway) and the browser would disagree, which
// React reports as a hydration mismatch (error #418) and then repairs by re-rendering the list.
// An explicit zone keeps both sides identical.
//
// The zone is the region's own, not UTC: a comment left at 9 pm in Chicago is December 1 for the
// region's readers, while a UTC pin printed December 2 (client report, 2026-12-01). The zones
// live on each region's config (REGIONS[id].card.timeZone, the same zone the Global presence
// card shows).
//
// Both the page's server render and the client's own new comment go through here, so there is a
// single formatting rule.
export function commentDate(iso: string, lang: string, timeZone: string): string {
  return new Date(iso).toLocaleDateString(lang, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  });
}
