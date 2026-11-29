import type { APIRoute } from "astro";
import { ensureDb, getMedia, mediaIsPublic } from "@/cms/db";
import { currentUser } from "@/cms/session";
import { getMediaObject } from "@/cms/storage";

export const prerender = false;

const bytesOf = (value: Buffer | string | Uint8Array | null | undefined): Uint8Array | null => {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return new Uint8Array(value);
  if (value instanceof Uint8Array) return value;
  const hex = value.replace(/^\\x/, "");
  return new Uint8Array(Buffer.from(hex, "hex"));
};

const safeName = (name: string, id: number): string => {
  const cleaned = name.replace(/[^\w.\- ]+/g, "").trim();
  return cleaned || `file-${id}`;
};

export const GET: APIRoute = async ({ params, cookies, url }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1) return new Response(null, { status: 404 });
  await ensureDb();
  const signedIn = await currentUser(cookies);
  if (!signedIn && !(await mediaIsPublic(id))) return new Response(null, { status: 404 });
  const media = await getMedia(id);
  if (!media) return new Response(null, { status: 404 });
  const name = safeName(media.name || "", id);
  const download = url.searchParams.get("download") === "1";

  let raw: Uint8Array | null = null;
  if (media.storage_key) {
    try {
      const buf = await getMediaObject(media.storage_key);
      raw = new Uint8Array(buf);
    } catch {
      return new Response(null, { status: 404 });
    }
  } else {
    raw = bytesOf(media.bytes);
  }
  if (!raw?.byteLength) return new Response(null, { status: 404 });

  const body = new Uint8Array(raw.byteLength);
  body.set(raw);
  return new Response(body, {
    headers: {
      "content-type": media.mime || "application/octet-stream",
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      "x-content-type-options": "nosniff",
      "cache-control": signedIn ? "private, max-age=3600" : "public, max-age=86400, immutable",
    },
  });
};
