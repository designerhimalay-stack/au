import type { APIRoute } from "astro";
import { authenticateApiKey, keyRegions } from "@/cms/api-keys";
import { displayName, ensureDb, listUsers } from "@/cms/db";

export const prerender = false;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/** GET /api/v1/content/authors - CMS users for the blog author picker (a limited key sees users who share a region). */
export const GET: APIRoute = async ({ request }) => {
  await ensureDb();
  const key = await authenticateApiKey(request);
  if (!key) return json({ error: "Invalid or missing API key." }, 401);
  const reach = keyRegions(key);
  const users = (await listUsers()).filter(
    (user) => user.role === "admin" || user.regions.some((region) => reach.includes(region)),
  );
  return json({
    items: users.map((user) => ({
      id: user.id,
      name: displayName(user),
      email: user.email,
    })),
  });
};
