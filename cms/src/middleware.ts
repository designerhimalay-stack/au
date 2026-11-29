import { defineMiddleware } from "astro:middleware";
import { databaseUrl, ensureDb } from "@/cms/db";
import { allowRate, clientIp } from "@/cms/rate-limit";
import { syncOnStartup } from "@/cms/site-build";

/* Security headers on every admin / API response, plus throttling for sign-in attempts
   and the external content API. */

const securityHeaders = (headers: Headers): void => {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("Cache-Control", headers.get("Cache-Control") ?? "private, no-store");
};

const tooMany = (retryAfter: number): Response => {
  const headers = new Headers({ "Content-Type": "application/json", "Retry-After": String(retryAfter) });
  securityHeaders(headers);
  return new Response(JSON.stringify({ message: "Too many requests." }), { status: 429, headers });
};

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** The API is called by servers with a key and no browser Origin, so Astro's built-in form check
    (which also rejects a DELETE with no body type) is off. Browser-driven pages get the same
    protection here: a state-changing request must come from this site. */
const crossSite = (request: Request): boolean => {
  if (request.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return origin === "null";
  let host = "";
  try {
    host = new URL(origin).host;
  } catch {
    return true;
  }
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0].trim();
  const own = forwarded || request.headers.get("host") || new URL(request.url).host;
  return host !== own;
};

let booted: Promise<void> | null = null;

/** Database setup and the "rebuild what this deploy is missing" check, once per process. */
const boot = (): void => {
  if (booted || !databaseUrl()) return;
  booted = ensureDb()
    .then(() => syncOnStartup())
    .catch((error) => {
      booted = null;
      console.error("Admin startup failed", error);
    });
};

export const onRequest = defineMiddleware(async (context, next) => {
  boot();
  const path = context.url.pathname.replace(/\/+$/, "");
  const method = context.request.method.toUpperCase();
  const ip = clientIp(context.request) || "unknown";

  if (STATE_CHANGING.has(method) && !path.startsWith("/api/v1/") && crossSite(context.request)) {
    return new Response("Cross-site requests are not allowed.", { status: 403 });
  }
  if (path === "/admin/login" && method === "POST" && !allowRate(`login:${ip}`, 10, 10 * 60 * 1000)) {
    return tooMany(600);
  }
  if (path.startsWith("/api/v1/")) {
    if (!allowRate(`api:all:${ip}`, 240, 60 * 1000)) return tooMany(60);
    if (method !== "GET" && method !== "HEAD" && !allowRate(`api:write:${ip}`, 60, 60 * 1000)) return tooMany(60);
  }

  const response = await next();
  const headers = new Headers(response.headers);
  securityHeaders(headers);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
});
