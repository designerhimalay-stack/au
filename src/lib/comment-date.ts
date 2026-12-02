// The date shown beside a comment.
//
// Pinned to UTC on purpose. A post page is rendered on the server and then hydrated in the
// visitor's browser, and an unpinned `toLocaleDateString` formats in each environment's own time
// zone. A comment posted late in the UTC day therefore rendered one date in the server's HTML and
// a different one in the browser, which React reports as a hydration mismatch (error #418) and
// then repairs by re-rendering the list. Keeping the zone fixed makes both sides agree.
//
// Both the page's server render and the client's own new comment go through here, so there is a
// single formatting rule.
export function commentDate(iso: string, lang: string): string {
  return new Date(iso).toLocaleDateString(lang, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
