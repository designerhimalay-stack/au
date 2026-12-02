// The rules a comment's text has to pass, shared by the comment form (src/components/blog/Comments.tsx)
// and the endpoint that stores it (src/pages/api/comments.ts).
//
// The server enforces these; the form mirrors them so a visitor sees the problem before sending.
// Two things are stopped here: raw HTML (stripped, so nothing can be stored as markup) and links
// (rejected, so the form cannot be used to promote an outside site). A stored comment is always
// rendered as plain text, never as markup.

export const NAME_MAX = 80;
export const EMAIL_MAX = 160;
export const BODY_MAX = 2000;
/** Shortest comment worth posting. */
export const BODY_MIN = 2;

export const NAME_MESSAGE = "Please enter your name.";
export const EMAIL_MESSAGE = "Please enter a valid email address.";
export const BODY_MESSAGE = "Please write a comment.";
export const LINK_MESSAGE = "Please do not include links in your comment.";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Something that reads as a link: a scheme (`https://`, `mailto:`, `ftp://`…), a `www.` host, or a
 * bare domain on a common TLD. A single character or a trailing dot is ignored on purpose, so
 * ordinary prose ("e.g.", "Mr. Smith", "Inc.", "version 2.0") is never mistaken for a link.
 */
const LINK_RE =
  /\b(?:[a-z][a-z0-9+.-]{1,15}:\/\/|www\.)\S+|\b[a-z0-9][a-z0-9-]{0,62}\.(?:com|org|edu|gov|io|co|info|biz|xyz|online|site|shop|store|app|dev|live|link|click|top|club|cc|ws|tk|ml|ga|cf|gq|ru|cn|in|uk|us|ca|au|ae|de|fr|es|it|nl|se|no|fi|dk|pl|br|mx|za|sg|my|ph|id|th|vn|jp|kr|hk|tw|nz|ie|ch|at|be|pt|gr|tr|il|sa|qa|kw|bh|om)\b/i;

/** True when the text holds something that looks like a link. */
export const containsLink = (text: string): boolean => LINK_RE.test(text);

/**
 * Removes anything that could be read as markup: real tags first, then any angle bracket left
 * behind, then the runs of space the removals leave. What remains is plain text.
 *
 * Only a genuine tag (`<b>`, `</p>`, `<a href="...">`) is matched, so prose that merely contains
 * a stray `<` or `>` keeps its words; the bracket pass below neutralises those instead.
 */
export const stripHtml = (input: string): string =>
  input
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/[<>]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export type CommentFields = { name: string; email: string; body: string };

export type CommentProblem = { field: keyof CommentFields; code: string; message: string };

export type CommentCheck = { ok: true; value: CommentFields } | { ok: false; problem: CommentProblem };

/** Cleans a submitted comment and returns the fields to store, or the first problem with it. */
export function checkComment(input: Partial<Record<keyof CommentFields, unknown>>): CommentCheck {
  const name = stripHtml(String(input.name ?? "")).slice(0, NAME_MAX);
  if (!name) return { ok: false, problem: { field: "name", code: "name_required", message: NAME_MESSAGE } };

  const email = String(input.email ?? "").trim().slice(0, EMAIL_MAX);
  if (!EMAIL_RE.test(email)) return { ok: false, problem: { field: "email", code: "email_invalid", message: EMAIL_MESSAGE } };

  const body = stripHtml(String(input.body ?? "")).slice(0, BODY_MAX);
  if (body.length < BODY_MIN) return { ok: false, problem: { field: "body", code: "body_required", message: BODY_MESSAGE } };
  if (containsLink(body)) return { ok: false, problem: { field: "body", code: "link_not_allowed", message: LINK_MESSAGE } };

  return { ok: true, value: { name, email, body } };
}
