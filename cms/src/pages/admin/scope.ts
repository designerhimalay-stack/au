import type { APIRoute } from "astro";
import { allowedRegions, SCOPE_COOKIE } from "@/cms/access";
import { isRegion } from "@/cms/regions";
import { currentUser } from "@/cms/session";
import { sessionCookieOptions } from "@/cms/auth";

export const prerender = false;

/* Remembers which region the editor is working in (or "all"), then returns them to the page they were on. */
export const GET: APIRoute = async ({ cookies, url, redirect }) => {
  const user = await currentUser(cookies);
  if (!user) return redirect("/admin/login/");
  const region = url.searchParams.get("region") ?? "all";
  if (isRegion(region) && allowedRegions(user).includes(region)) {
    cookies.set(SCOPE_COOKIE, region, { ...sessionCookieOptions(), maxAge: 60 * 60 * 24 * 365 });
  } else {
    cookies.delete(SCOPE_COOKIE, { path: "/" });
  }
  const next = url.searchParams.get("next") ?? "";
  const safe = next.startsWith("/admin/") || next === "/admin" ? next : "/admin/";
  return redirect(safe);
};
