// Comment intake for the blog: the form at the bottom of a post posts here and the comment is
// stored in the admin's Postgres database (table `comments`, see cms/src/cms/migrations/006_comments.sql)
// and goes live at once. Comments are never pre-approved; an admin hides or deletes one afterwards.
//
// The spam handling follows src/pages/api/lead.ts: a same-origin check, a render timestamp and an
// interaction flag (a plain POST bot cannot fake them without running the page's JS), a per-IP rate
// limit, and Cloudflare Turnstile when TURNSTILE_SECRET_KEY is set (the same keys the contact form uses).
//
// The text itself is cleaned and checked by src/lib/comment-text.ts: HTML is stripped and links are
// rejected, so the form cannot be used to post markup or to promote an outside site.
//
//   DATABASE_URL  required to store a comment
//   TURNSTILE_SECRET_KEY  optional; when set, every comment needs a token that passes the check
import type { APIRoute } from "astro";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { REGION } from "../../brand/regions";
import { checkComment } from "../../lib/comment-text";
import { insertComment } from "../../data/comments";
import { blogWith } from "../../data/blog";
import { loadCms } from "../../data/cms-live";

export const prerender = false;

const TURNSTILE_VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** A real visitor needs at least this long to load the page and write a comment. */
const MIN_INTERACTION_MS = 2000;
/** Post slugs are lowercase words joined by hyphens. */
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,120}$/;
/** Comments go public at once, so this is tighter than the lead form's own limit. */
const RATE_MAX = 3;
const RATE_WINDOW_MS = 10 * 60_000;

const LOG_FILE = join(process.cwd(), "logs", "comment-requests.log");
let logDirReady: Promise<void> | null = null;

/** One JSON line per request (region, outcome, slug, email domain only, timing signals, UA, origin):
 *  enough to debug a report like "my comment did not appear" without storing anything personal
 *  beyond the email's domain. */
function logRequest(entry: Record<string, unknown>) {
  (logDirReady ??= mkdir(join(process.cwd(), "logs"), { recursive: true }).then(() => undefined))
    .then(() => appendFile(LOG_FILE, JSON.stringify({ time: new Date().toISOString(), region: REGION.id, ...entry }) + "\n"))
    .catch((error) => console.error("Could not write the comment request log:", error));
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const emailDomain = (email: string) => email.split("@")[1]?.toLowerCase() ?? "";

let warnedNoCaptcha = false;
const hits = new Map<string, number[]>();
const limited = (ip: string) => {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_MAX;
};

/** Asks Cloudflare whether the visitor passed the challenge; null when the check itself could not run. */
async function passedTurnstile(secret: string, token: string, ip: string): Promise<boolean | null> {
  if (!token) return false;
  try {
    const res = await fetch(TURNSTILE_VERIFY, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch (error) {
    console.error("Turnstile verification failed to run:", error);
    return null;
  }
}

export const POST: APIRoute = async ({ request }) => {
  const ctx = {
    slug: "",
    emailDomain: "",
    elapsedMs: null as number | null,
    interacted: false,
    userAgent: request.headers.get("user-agent") ?? "",
    origin: request.headers.get("origin") ?? "",
  };
  const respond = (status: number, body: Record<string, unknown>) => {
    const outcome = typeof body.code === "string" ? body.code : body.ok ? "ok" : String(status);
    logRequest({ outcome, ...ctx });
    return json(status, body);
  };

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (ctx.origin && new URL(ctx.origin).host !== host) return respond(400, { ok: false, code: "bad_origin" });

  if (!process.env.DATABASE_URL) return respond(503, { ok: false, code: "not_configured" });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return respond(400, { ok: false, code: "bad_json" });
  }

  ctx.slug = text(body.slug, 140);
  ctx.emailDomain = emailDomain(text(body.email, 200));

  const renderedAt = Number(body.rendered_at);
  ctx.elapsedMs = Number.isFinite(renderedAt) ? Date.now() - renderedAt : null;
  ctx.interacted = text(body.interacted, 10) === "1";
  // Signals a plain POST bot cannot fake without running the page's JS. Failing one is a real,
  // visible error, never a fake success.
  if (ctx.elapsedMs === null || ctx.elapsedMs < MIN_INTERACTION_MS) {
    return respond(400, { ok: false, code: "too_fast", message: "Please try again." });
  }
  if (!ctx.interacted) {
    return respond(400, { ok: false, code: "no_interaction", message: "Please fill in the form and try again." });
  }

  const checked = checkComment({ name: body.name, email: body.email, body: body.body });
  if (!checked.ok) return respond(422, { ok: false, ...checked.problem });

  if (!SLUG_RE.test(ctx.slug)) return respond(404, { ok: false, code: "unknown_post" });
  // Only a post this site actually serves can take a comment.
  const { hasPage } = blogWith(await loadCms());
  if (!hasPage(ctx.slug)) return respond(404, { ok: false, code: "unknown_post" });

  const ip = ((request.headers.get("x-forwarded-for") ?? "").split(",")[0] || request.headers.get("x-real-ip") || "").trim();
  if (limited(ip || "unknown")) {
    return respond(429, { ok: false, code: "rate_limited", message: "That is a few comments in a row. Please try again shortly." });
  }

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (secret) {
    const passed = await passedTurnstile(secret, text(body["cf-turnstile-response"], 2048), ip);
    if (passed === null) return respond(502, { ok: false, code: "captcha_unavailable" });
    if (!passed) return respond(403, { ok: false, code: "captcha_failed" });
  } else if (!warnedNoCaptcha) {
    warnedNoCaptcha = true;
    console.warn("TURNSTILE_SECRET_KEY is not set: comments are accepted without a captcha check.");
  }

  try {
    const comment = await insertComment({ slug: ctx.slug, ...checked.value });
    return respond(200, { ok: true, comment });
  } catch (error) {
    console.error("Could not store the comment:", error);
    return respond(502, { ok: false, code: "upstream" });
  }
};
