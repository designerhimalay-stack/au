// Lead intake: the contact form posts here and this forwards the lead to the oERP CRM website-form webhook
// (https://oerp.otssolutions.com/api/public/webhook/website-form). It runs on the server so the oERP API key
// is never sent to the browser.
//   OERP_LEAD_API_KEY   required: the active key from oERP's api_master
//   OERP_WEBHOOK_URL    optional: defaults to the production webhook
//   TURNSTILE_SECRET_KEY  Cloudflare Turnstile secret; when set, every lead needs a token that passes the check
//                         (the site key is the public PUBLIC_TURNSTILE_SITE_KEY used by the form at build time)
// Without a key the endpoint answers 503 and the form falls back to the visitor's mail app.
import type { APIRoute } from "astro";
import formNames from "../../data/form-names.json";
import { REGION } from "../../brand/regions";

export const prerender = false;

const DEFAULT_WEBHOOK = "https://oerp.otssolutions.com/api/public/webhook/website-form";
const COUNTRY = { us: "United States", au: "Australia", in: "India", uae: "United Arab Emirates" } as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TURNSTILE_VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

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
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"))) {
    return json(400, { ok: false, code: "bad_origin" });
  }

  const apikey = process.env.OERP_LEAD_API_KEY;
  if (!apikey) return json(503, { ok: false, code: "not_configured" });

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json(400, { ok: false, code: "bad_json" });
  }

  // Hidden field real visitors never fill in.
  if (text(body.website, 200)) return json(200, { ok: true });

  const name = text(body.name, 120);
  const email = text(body.email, 200);
  const message = text(body.message, 5000);
  const formName = text(body["form-name"], 120);
  if (!name || !EMAIL_RE.test(email) || !message) return json(400, { ok: false, code: "invalid" });
  if (!ALLOWED.has(formName)) return json(400, { ok: false, code: "unknown_form" });

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (limited(ip || "unknown")) return json(429, { ok: false, code: "rate_limited" });

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (secret) {
    const passed = await passedTurnstile(secret, text(body["cf-turnstile-response"], 2048), ip);
    if (passed === null) return json(502, { ok: false, code: "captcha_unavailable" });
    if (!passed) return json(403, { ok: false, code: "captcha_failed" });
  } else if (!warnedNoCaptcha) {
    warnedNoCaptcha = true;
    console.warn("TURNSTILE_SECRET_KEY is not set: leads are accepted without a captcha check.");
  }

  const [first, ...rest] = name.split(/\s+/);
  const lead: Record<string, string> = {
    Formname: formName,
    apikey,
    Name: name,
    ...(rest.length ? { Firstname: first, Lastname: rest.join(" ") } : {}),
    Email: email,
    Phone: text(body.phone, 40),
    Company: text(body.company, 200),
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
    if (res.ok) return json(200, { ok: true });
    // Same company, country, phone, name and email already in the CRM.
    if (res.status === 409) return json(200, { ok: true, duplicate: true });
    console.error(`oERP lead webhook rejected "${formName}": ${res.status} ${(await res.text()).slice(0, 300)}`);
  } catch (error) {
    console.error("oERP lead webhook failed:", error);
  }
  return json(502, { ok: false, code: "upstream" });
};
