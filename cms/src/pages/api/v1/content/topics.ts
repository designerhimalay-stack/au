import type { APIRoute } from "astro";
import { authenticateApiKey } from "@/cms/api-keys";
import { ensureDb, listTopics } from "@/cms/db";

export const prerender = false;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/** GET /api/v1/content/topics - topics assignable on blog create/update. */
export const GET: APIRoute = async ({ request }) => {
  await ensureDb();
  if (!(await authenticateApiKey(request))) return json({ error: "Invalid or missing API key." }, 401);
  const topics = await listTopics();
  return json({
    items: topics.map((topic) => ({
      id: topic.id,
      name: topic.name,
      slug: topic.slug,
    })),
  });
};
