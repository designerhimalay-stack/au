/* The visitor's cookie choice, kept on their device only.

   The site sets no cookie of its own. "Essential only" keeps optional media
   (the YouTube embed, where one is used) off the site; "Accept all" lets it
   load. Functional widgets the visitor needs regardless (the oERP jobs
   listing) are never gated on this choice.

   Storage can be unavailable (private windows, blocked site data), so every
   read and write is guarded and a missing value just means "not chosen". */

export type Consent = "all" | "essential";

const KEY = "ac-consent";
const EVENT = "ac:consent";

export const getConsent = (): Consent | null => {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "all" || value === "essential" ? value : null;
  } catch {
    return null;
  }
};

export const setConsent = (value: Consent): void => {
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    /* storage blocked: the choice holds for this page view only */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: value }));
};

/** Ask the cookie notice to show itself again (the footer's "Cookie settings"). */
export const reopenConsent = (): void => {
  window.dispatchEvent(new CustomEvent("ac:consent-open"));
};
