// Checks whether an email address's domain is a free, generic, or disposable provider
// (src/data/generic-email-domains.ts) rather than a business domain. Server-only: this
// pulls in the full domain list, so it must never be imported from a client component.
//
// Also rejects a disposable brand on a TLD not in the domain list (DISPOSABLE_BRAND_FRAGMENTS,
// matched against a whole domain label, not a substring) and documentation/placeholder
// domains and reserved TLDs (RESERVED_OR_FAKE_DOMAINS, RESERVED_TLDS). Both merged in from
// jg-website's src/lib/free-email-domains.ts.
import {
  DISPOSABLE_BRAND_FRAGMENTS,
  GENERIC_EMAIL_DOMAINS,
  RESERVED_OR_FAKE_DOMAINS,
  RESERVED_TLDS,
} from "@/data/generic-email-domains";

const GENERIC_DOMAINS = new Set(GENERIC_EMAIL_DOMAINS);
const BRAND_FRAGMENTS = new Set(DISPOSABLE_BRAND_FRAGMENTS);
const RESERVED_DOMAINS = new Set(RESERVED_OR_FAKE_DOMAINS);
const RESERVED_SUFFIXES = new Set(RESERVED_TLDS);

/** The part after the last "@", trimmed and lowercased. Empty when there is no "@". */
export function emailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  if (at === -1) return "";
  return email.slice(at + 1).trim().toLowerCase();
}

/** True when `domain` itself, or a suffix of it, is in `set` (so "mail.yahoo.com" matches
    a set containing "yahoo.com"). Handles a single-label domain like "localhost" too. */
function matchesDomainOrSubdomain(domain: string, set: Set<string>): boolean {
  const labels = domain.split(".");
  if (labels.length === 1) return set.has(domain);
  for (let i = 0; i < labels.length - 1; i++) {
    if (set.has(labels.slice(i).join("."))) return true;
  }
  return false;
}

/** True when a whole label of the domain is itself a known disposable-mail brand,
    catching a listed provider on a TLD the domain list doesn't carry (e.g. "yopmail.xx"). */
function hasDisposableBrandFragment(domain: string): boolean {
  return domain.split(".").some((label) => BRAND_FRAGMENTS.has(label));
}

/** True when the domain is a free, generic, or disposable mail provider: in the domain
    list (exactly or as a subdomain), or carrying a known disposable brand as a label. */
export function isGenericEmailDomain(email: string): boolean {
  const domain = emailDomain(email);
  if (!domain) return true;
  return matchesDomainOrSubdomain(domain, GENERIC_DOMAINS) || hasDisposableBrandFragment(domain);
}

/** True when the domain is a documentation/placeholder domain (example.com, test.com, ...)
    or ends in a reserved TLD (.example, .test, .invalid, .local, .onion) — never a real
    work inbox, regardless of the business-email toggle. */
export function isReservedOrFakeEmail(email: string): boolean {
  const domain = emailDomain(email);
  if (!domain) return true;
  if (matchesDomainOrSubdomain(domain, RESERVED_DOMAINS)) return true;
  const labels = domain.split(".");
  const tld = labels[labels.length - 1];
  return RESERVED_SUFFIXES.has(tld);
}

/** True when the address looks like a work/business email: not a free, generic, or
    disposable domain, and not a documentation/placeholder domain. */
export function isBusinessEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return !isGenericEmailDomain(trimmed) && !isReservedOrFakeEmail(trimmed);
}

export const BUSINESS_EMAIL_MESSAGE =
  "Please use your work email address. Personal email providers like Gmail or Yahoo are not accepted.";
