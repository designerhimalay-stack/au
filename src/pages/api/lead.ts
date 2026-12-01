// Lead intake: the contact form posts here and this forwards the lead to the oERP CRM website-form webhook
// (https://oerp.otssolutions.com/api/public/webhook/website-form). It runs on the server so the oERP API key
// is never sent to the browser.
//   OERP_LEAD_API_KEY   required: the active key from oERP's api_master
//   OERP_WEBHOOK_URL    optional: defaults to the production webhook
//   TURNSTILE_SECRET_KEY  Cloudflare Turnstile secret; when set, every lead needs a token that passes the check
//                         (the site key is the public PUBLIC_TURNSTILE_SITE_KEY used by the form at build time)
// Without a key the endpoint answers 503 and the form falls back to the visitor's mail app.
import type { APIRoute } from "astro";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import formNames from "../../data/form-names.json";
import { REGION } from "../../brand/regions";
import { siteSettings } from "../../data/site-settings";
import { BUSINESS_EMAIL_MESSAGE, isBusinessEmail } from "../../lib/business-email";
import { isValidPhone } from "../../lib/phone";

export const prerender = false;

const DEFAULT_WEBHOOK = "https://oerp.otssolutions.com/api/public/webhook/website-form";
const COUNTRY = { us: "United States", au: "Australia", in: "India", uae: "United Arab Emirates" } as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TURNSTILE_VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;
// A real visitor needs at least this long to load the page, read it and fill in a field;
// a submission faster than this skipped rendering (the common lead-form spam pattern).
const MIN_INTERACTION_MS = 2000;

const LOG_FILE = join(process.cwd(), "logs", "lead-requests.log");
let logDirReady: Promise<void> | null = null;

/** One JSON line per request (region, outcome, form, email domain only, timing/interaction
 *  signals, UA, origin): enough to debug a report like "the form didn't work" without
 *  storing anything personal beyond the email's domain. */
function logRequest(entry: Record<string, unknown>) {
  (logDirReady ??= mkdir(join(process.cwd(), "logs"), { recursive: true }).then(() => undefined))
    .then(() => appendFile(LOG_FILE, JSON.stringify({ time: new Date().toISOString(), region: REGION.id, ...entry }) + "\n"))
    .catch((error) => console.error("Could not write the lead request log:", error));
}

const emailDomain = (email: string) => email.split("@")[1]?.toLowerCase() ?? "";

const regionForms = (formNames as Record<string, { default: string; blogPost: string; event: string; pages: Record<string, string> }>)[REGION.id];
const ALLOWED = new Set([regionForms.default, regionForms.blogPost, regionForms.event, ...Object.values(regionForms.pages)]);

let warnedNoCaptcha = false;
const hits = new Map<string, number[]>();
const limited = (ip: string) => {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 8;
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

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

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export const POST: APIRoute = async ({ request }) => {
  const ctx = {
    formName: "",
    emailDomain: "",
    honeypotLegacy: false,
    elapsedMs: null as number | null,
    interacted: false,
    userAgent: request.headers.get("user-agent") ?? "",
    origin: request.headers.get("origin") ?? "",
  };
  const respond = (status: number, body: Record<string, unknown>) => {
    const outcome = typeof body.code === "string" ? body.code : body.ok ? (body.duplicate ? "duplicate" : "ok") : String(status);
    logRequest({ outcome, ...ctx });
    return json(status, body);
  };

  if (ctx.origin && new URL(ctx.origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return respond(400, { ok: false, code: "bad_origin" });
  }

  const apikey = process.env.OERP_LEAD_API_KEY;
  if (!apikey) return respond(503, { ok: false, code: "not_configured" });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return respond(400, { ok: false, code: "bad_json" });
  }

  ctx.formName = text(body["form-name"], 120);
  // Legacy hidden "website" field from an old cached page (removed from the form: Chrome's
  // autofill was seen filling it despite being renamed and hardened). Tolerated, never used
  // to silently drop a real lead: just logged so a lingering old page build shows up.
  if (text(body.website, 200)) ctx.honeypotLegacy = true;

  const renderedAt = Number(body.rendered_at);
  ctx.elapsedMs = Number.isFinite(renderedAt) ? Date.now() - renderedAt : null;
  ctx.interacted = text(body.interacted, 10) === "1";
  // A render-timestamp and an interaction flag set by the browser on first focus/input:
  // signals a plain POST bot cannot fake without also running the page's JS. Unlike the old
  // honeypot, failing these returns a real, visible error rather than a fake 200.
  if (ctx.elapsedMs === null || ctx.elapsedMs < MIN_INTERACTION_MS) {
    return respond(400, { ok: false, code: "too_fast", message: "Please try again." });
  }
  if (!ctx.interacted) {
    return respond(400, { ok: false, code: "no_interaction", message: "Please fill in the form and try again." });
  }

  const name = text(body.name, 120);
  const email = text(body.email, 200);
  ctx.emailDomain = emailDomain(email);
  const company = text(body.company, 200);
  const phone = text(body.phone, 40);
  const message = text(body.message, 5000);
  if (!name) return respond(400, { ok: false, code: "invalid", field: "name" });
  if (!EMAIL_RE.test(email)) return respond(400, { ok: false, code: "invalid", field: "email" });
  if (!ALLOWED.has(ctx.formName)) return respond(400, { ok: false, code: "unknown_form" });

  const flags = await siteSettings();

  if (flags.businessEmailsOnly && !isBusinessEmail(email)) {
    return respond(422, { ok: false, code: "business_email_required", field: "email", message: BUSINESS_EMAIL_MESSAGE });
  }
  if (flags.companyNameRequired && !company) {
    return respond(422, { ok: false, code: "company_required", field: "company", message: "Please enter your company name." });
  }
  if (flags.phoneMandatory && !phone) {
    return respond(422, { ok: false, code: "phone_required", field: "phone", message: "Please enter your phone number." });
  }
  if (phone && !isValidPhone(phone)) {
    return respond(422, { ok: false, code: "phone_invalid", field: "phone", message: "Please enter a valid phone number." });
  }
  if (flags.enquiryDetailMandatory && !message) {
    return respond(422, { ok: false, code: "message_required", field: "message", message: "Please tell us how we can help." });
  }

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (limited(ip || "unknown")) return respond(429, { ok: false, code: "rate_limited" });

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (secret) {
    const passed = await passedTurnstile(secret, text(body["cf-turnstile-response"], 2048), ip);
    if (passed === null) return respond(502, { ok: false, code: "captcha_unavailable" });
    if (!passed) return respond(403, { ok: false, code: "captcha_failed" });
  } else if (!warnedNoCaptcha) {
    warnedNoCaptcha = true;
    console.warn("TURNSTILE_SECRET_KEY is not set: leads are accepted without a captcha check.");
  }

  const [first, ...rest] = name.split(/\s+/);
  const lead: Record<string, string> = {
    Formname: ctx.formName,
    apikey,
    Name: name,
    ...(rest.length ? { Firstname: first, Lastname: rest.join(" ") } : {}),
    Email: email,
    Phone: phone,
    Company: company,
    Subject: text(body.topic, 200),
    Message: message,
    url: text(body.page, 500),
  };
  if (ip) lead.ip = ip;
  else lead.country = COUNTRY[REGION.id];
  for (const k of UTM) {
    const v = text(body[k], 200);
    if (v) lead[k] = v;
  }

  try {
    const res = await fetch(process.env.OERP_WEBHOOK_URL || DEFAULT_WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lead),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return respond(200, { ok: true });
    // Same company, country, phone, name and email already in the CRM.
    if (res.status === 409) return respond(200, { ok: true, duplicate: true });
    console.error(`oERP lead webhook rejected "${ctx.formName}": ${res.status} ${(await res.text()).slice(0, 300)}`);
  } catch (error) {
    console.error("oERP lead webhook failed:", error);
  }
  return respond(502, { ok: false, code: "upstream" });
};
