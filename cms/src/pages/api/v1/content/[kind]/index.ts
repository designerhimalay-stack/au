import type { APIRoute } from "astro";
import { authenticateApiKey } from "@/cms/api-keys";
import { asKind, listContent, upsertContent } from "@/cms/content-api";
import { ensureDb } from "@/cms/db";

export const prerender = false;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/** GET /api/v1/content/:kind?region=au - entries the key can see, optionally for one region. */
export const GET: APIRoute = async ({ params, request, url }) => {
  await ensureDb();
  const key = await authenticateApiKey(request);
  if (!key) return json({ error: "Invalid or missing API key." }, 401);
  const kind = asKind(params.kind);
  if (!kind) return json({ error: "Use blog, whitepaper or event." }, 404);
  const result = await listContent(kind, key, url.searchParams.get("region"));
  if ("error" in result) return json({ error: result.error }, result.status);
  return json({ kind, items: result.items });
};

export const POST: APIRoute = async ({ params, request }) => {
  await ensureDb();
  const key = await authenticateApiKey(request);
  if (!key) return json({ error: "Invalid or missing API key." }, 401);
  const kind = asKind(params.kind);
  if (!kind) return json({ error: "Use blog, whitepaper or event." }, 404);
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  const result = await upsertContent(kind, payload, null, key);
  if ("error" in result) return json({ error: result.error }, result.status);
  return json({ item: result.entry }, 201);
};
