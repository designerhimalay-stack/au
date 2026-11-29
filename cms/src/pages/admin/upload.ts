import type { APIRoute } from "astro";
import { ensureDb } from "@/cms/db";
import { currentUser } from "@/cms/session";
import { readImage } from "@/cms/upload";

export const prerender = false;

/* Authenticated image upload for the rich-text editor. Returns /media/:id. */

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await currentUser(cookies);
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  try {
    await ensureDb();
    const form = await request.formData();
    const image = await readImage(form.get("file") ?? form.get("image"));
    if ("error" in image) return Response.json({ error: image.error }, { status: 400 });
    if ("empty" in image) return Response.json({ error: "Choose an image." }, { status: 400 });
    return Response.json({ id: image.id, url: `/media/${image.id}` });
  } catch (caught) {
    console.error("CMS image upload failed", caught);
    const message = caught instanceof Error ? caught.message : "";
    const error =
      /Object storage is not configured/i.test(message)
        ? "Image storage is not configured on the server."
        : "Could not upload that image. Try a smaller JPEG, PNG, WebP or GIF.";
    return Response.json({ error }, { status: 500 });
  }
};
