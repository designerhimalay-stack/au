import type { APIRoute } from "astro";
import { authenticateApiKey } from "@/cms/api-keys";
import { asKind, getContent, removeContent, upsertContent } from "@/cms/content-api";
import { ensureDb } from "@/cms/db";

export const prerender = false;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/** GET /api/v1/content/:kind/:idOrSlug?region=au - a slug can exist in several regions, so add ?region= for those. */
export const GET: APIRoute = async ({ params, request, url }) => {
  await ensureDb();
  const key = await authenticateApiKey(request);
  if (!key) return json({ error: "Invalid or missing API key." }, 401);
  const kind = asKind(params.kind);
  if (!kind || !params.id) return json({ error: "Not found." }, 404);
  const item = await getContent(kind, params.id, key, url.searchParams.get("region"));
  if (!item) return json({ error: "Not found." }, 404);
  return json({ item });
};

export const PUT: APIRoute = async ({ params, request }) => {
  await ensureDb();
  const key = await authenticateApiKey(request);
  if (!key) return json({ error: "Invalid or missing API key." }, 401);
  const kind = asKind(params.kind);
  const id = Number(params.id);
  if (!kind || !Number.isInteger(id) || id < 1) return json({ error: "Not found." }, 404);
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  const result = await upsertContent(kind, payload, id, key);
  if ("error" in result) return json({ error: result.error }, result.status);
  return json({ item: result.entry });
};

export const PATCH: APIRoute = PUT;

export const DELETE: APIRoute = async ({ params, request }) => {
  await ensureDb();
  const key = await authenticateApiKey(request);
  if (!key) return json({ error: "Invalid or missing API key." }, 401);
  const kind = asKind(params.kind);
  const id = Number(params.id);
  if (!kind || !Number.isInteger(id) || id < 1) return json({ error: "Not found." }, 404);
  const result = await removeContent(kind, id, key);
  if ("error" in result) return json({ error: result.error }, result.status);
  return json({ ok: true });
};
