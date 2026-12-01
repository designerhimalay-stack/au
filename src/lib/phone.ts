// Server-side phone number validation: after stripping common formatting (spaces,
// parentheses, dots, dashes), a plausible phone number is an optional leading "+" plus
// 7 to 15 digits (E.164's own digit-count range).
const DIGITS_RE = /^\+?\d{7,15}$/;

export function isValidPhone(raw: string): boolean {
  const stripped = raw.replace(/[\s().-]/g, "");
  return DIGITS_RE.test(stripped);
}
