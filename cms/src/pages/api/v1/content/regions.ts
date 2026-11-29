import type { APIRoute } from "astro";
import { authenticateApiKey, keyRegions } from "@/cms/api-keys";
import { ensureDb } from "@/cms/db";
import { REGIONS } from "@/cms/regions";

export const prerender = false;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/** GET /api/v1/content/regions - the region ids this key can publish to. */
export const GET: APIRoute = async ({ request }) => {
  await ensureDb();
  const key = await authenticateApiKey(request);
  if (!key) return json({ error: "Invalid or missing API key." }, 401);
  const reach = keyRegions(key);
  return json({
    items: REGIONS.filter((region) => reach.includes(region.id)).map((region) => ({
      id: region.id,
      name: region.label,
      basePath: region.base || "/",
    })),
  });
};
