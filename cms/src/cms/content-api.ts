import { canDeleteEntry, canSeeEntry, mergeRegions, type allowedRegions } from "@/cms/access";
import { keyRegions, type ApiKeyRow } from "@/cms/api-keys";
import {
  deleteEntries,
  entryById,
  entryBySlug,
  listEntries,
  releaseMedia,
  resolveTopic,
  saveEntry,
  saveMedia,
  slugConflicts,
  SlugTakenError,
  type EntryInput,
  type EntryRow,
  type Kind,
  type Status,
} from "@/cms/db";
import { cleanRegions, isRegion, publicPath, regionLabel, REGION_IDS, type RegionId } from "@/cms/regions";
import {
  formatHighlights,
  isEmptyHtml,
  parseHighlights,
  plainFromHtml,
  readTimeForHtml,
  sanitizeHtml,
  slugifyTitle,
} from "@/cms/text";

/* Shared create / update / delete for the external API. The JSON body mirrors the fields on the
   admin's edit screens, plus `regions`: the sites the entry is published to. A key limited to
   some regions only sees and changes content in those regions. */

const KINDS = new Set<Kind>(["blog", "whitepaper", "event"]);

export const asKind = (value: string | undefined): Kind | null =>
  value && KINDS.has(value as Kind) ? (value as Kind) : null;

type Json = Record<string, unknown>;
type Actor = Parameters<typeof allowedRegions>[0];

/** A key behaves like an editor limited to the key's regions (a key with none is unrestricted). */
export const keyActor = (key: ApiKeyRow): Actor =>
  key.regions.length ? { role: "contributor", regions: key.regions } : { role: "admin", regions: [] };

const clean = (value: string): string => value.trim();

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const optionalText = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const boolish = (value: unknown): boolean => value === true || value === "true" || value === 1 || value === "1";

interface BinaryUpload {
  mime: string;
  data: string;
  name?: string;
}

const readBinary = async (
  value: unknown,
): Promise<{ id: number; name: string } | { empty: true } | { error: string }> => {
  if (value === null) return { empty: true };
  if (!value || typeof value !== "object") return { empty: true };
  const upload = value as BinaryUpload;
  if (!upload.data || !upload.mime) return { empty: true };
  const allowedImage = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
  const allowedFile = new Set([
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ]);
  const allowed = new Set([...allowedImage, ...allowedFile]);
  if (!allowed.has(upload.mime)) return { error: "Unsupported file type." };
  const raw = upload.data.includes(",") ? upload.data.split(",").pop() || "" : upload.data;
  let bytes: Buffer;
  try {
    bytes = Buffer.from(raw, "base64");
  } catch {
    return { error: "File data must be base64." };
  }
  if (!bytes.length) return { empty: true };
  if (bytes.length > 20_000_000) return { error: "That file is over 20MB." };
  const id = await saveMedia(bytes, upload.mime, upload.name || "");
  return { id, name: upload.name || "" };
};

const highlightsFrom = (payload: Json): { title: string; body: string }[] => {
  if (Array.isArray(payload.highlights)) {
    return payload.highlights
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const row = item as { title?: unknown; body?: unknown };
        const title = text(row.title).trim();
        if (!title) return null;
        return { title, body: text(row.body).trim() };
      })
      .filter((item): item is { title: string; body: string } => Boolean(item));
  }
  return parseHighlights(text(payload.highlightsText));
};

export const entryToJson = (row: EntryRow) => {
  const body = row.body;
  return {
    id: row.id,
    kind: row.kind,
    slug: row.slug,
    title: row.title,
    status: row.status,
    regions: row.regions,
    urls: Object.fromEntries(row.regions.map((region) => [region, publicPath(region, row.kind, row.slug)])),
    summary: row.summary,
    category: row.category,
    topicId: row.topic_id,
    authorId: row.author_id,
    coverId: row.cover_id,
    coverUrl: row.cover_id ? `/media/${row.cover_id}` : null,
    fileId: row.file_id,
    fileName: row.file_name,
    fileUrl: row.file_id ? `/media/${row.file_id}?download=1` : null,
    publishedAt: row.published_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
    seoKeywords: row.seo_keywords,
    canonicalUrl: row.canonical_url,
    socialTitle: typeof body.socialTitle === "string" ? body.socialTitle : "",
    socialDescription: typeof body.socialDescription === "string" ? body.socialDescription : "",
    body: {
      html: typeof body.html === "string" ? body.html : undefined,
      introHtml: typeof body.introHtml === "string" ? body.introHtml : undefined,
      intro: Array.isArray(body.intro) ? body.intro : undefined,
      highlightsTitle: typeof body.highlightsTitle === "string" ? body.highlightsTitle : undefined,
      highlights: Array.isArray(body.highlights) ? body.highlights : undefined,
      tagline: typeof body.tagline === "string" ? body.tagline : undefined,
      description: typeof body.description === "string" || Array.isArray(body.description) ? body.description : undefined,
      start: typeof body.start === "string" ? body.start : undefined,
      end: typeof body.end === "string" ? body.end : undefined,
      dates: typeof body.dates === "string" ? body.dates : undefined,
      place: typeof body.place === "string" ? body.place : undefined,
      city: typeof body.city === "string" ? body.city : undefined,
      register: typeof body.register === "string" ? body.register : undefined,
      authorName: typeof body.authorName === "string" ? body.authorName : undefined,
      readTime: typeof body.readTime === "string" ? body.readTime : undefined,
      published: typeof body.published === "string" ? body.published : undefined,
      modified: typeof body.modified === "string" ? body.modified : undefined,
    },
  };
};

type ApiResult<T> = ({ ok: true } & T) | { error: string; status: number };

/** `region` narrows the list to one region (it must be one the key may use). */
export const listContent = async (
  kind: Kind,
  key: ApiKeyRow,
  region?: string | null,
): Promise<ApiResult<{ items: ReturnType<typeof entryToJson>[] }>> => {
  const reach = keyRegions(key);
  let scope = reach;
  if (region) {
    if (!isRegion(region)) return { error: `Unknown region "${region}". Use ${REGION_IDS.join(", ")}.`, status: 400 };
    if (!reach.includes(region)) return { error: `This API key cannot use ${regionLabel(region)}.`, status: 403 };
    scope = [region];
  }
  return { ok: true, items: (await listEntries(kind, scope)).map(entryToJson) };
};

export const getContent = async (
  kind: Kind,
  idOrSlug: string,
  key: ApiKeyRow,
  region?: string | null,
): Promise<ReturnType<typeof entryToJson> | null> => {
  const actor = keyActor(key);
  const id = Number(idOrSlug);
  let row: EntryRow | undefined;
  if (Number.isInteger(id) && id > 0) row = await entryById(id);
  else {
    const wanted = region && isRegion(region) ? region : undefined;
    row = await entryBySlug(kind, idOrSlug, wanted);
    if (row && !wanted && !canSeeEntry(actor, row.regions)) {
      /* The same slug can exist in several regions; find the one this key can reach. */
      const reach = keyRegions(key);
      for (const candidate of reach) {
        const hit = await entryBySlug(kind, idOrSlug, candidate);
        if (hit) {
          row = hit;
          break;
        }
      }
    }
  }
  if (!row || row.kind !== kind || !canSeeEntry(actor, row.regions)) return null;
  return entryToJson(row);
};

const regionsFromPayload = (payload: Json): RegionId[] | null => {
  const raw = payload.regions ?? payload.region;
  if (raw === undefined || raw === null) return null;
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  if (list.length === 1 && typeof list[0] === "string" && list[0].trim().toLowerCase() === "all") return [...REGION_IDS];
  if (typeof raw === "string" && raw.trim().toLowerCase() === "all") return [...REGION_IDS];
  return cleanRegions(list);
};

export const upsertContent = async (
  kind: Kind,
  payload: Json,
  existingId: number | null,
  key: ApiKeyRow,
): Promise<ApiResult<{ entry: ReturnType<typeof entryToJson> }>> => {
  const actor = keyActor(key);
  const reach = keyRegions(key);
  const existing = existingId ? await entryById(existingId) : undefined;
  if (existingId && (!existing || existing.kind !== kind || !canSeeEntry(actor, existing.regions))) {
    return { error: "Not found.", status: 404 };
  }

  /* Regions: the sites this entry belongs to. */
  const requested = regionsFromPayload(payload);
  if (requested && "regions" in payload && Array.isArray(payload.regions) && requested.length !== payload.regions.length) {
    const bad = payload.regions.filter((value) => !isRegion(typeof value === "string" ? value.trim().toLowerCase() : ""));
    if (bad.length) return { error: `Unknown region: ${bad.join(", ")}. Use ${REGION_IDS.join(", ")}.`, status: 400 };
  }
  let regions: RegionId[];
  if (requested === null) {
    if (existing) regions = existing.regions;
    else if (reach.length === 1) regions = reach;
    else return { error: `regions is required (any of ${REGION_IDS.join(", ")}).`, status: 400 };
  } else {
    const outside = requested.filter((region) => !reach.includes(region));
    if (outside.length) {
      return { error: `This API key cannot use: ${outside.map(regionLabel).join(", ")}.`, status: 403 };
    }
    regions = existing ? mergeRegions(existing.regions, requested, reach) : requested;
  }
  if (!regions.length) return { error: "regions must include at least one region.", status: 400 };

  const title = text(payload.title).trim() || existing?.title || "";
  const slug = slugifyTitle(optionalText(payload.slug)?.trim() || existing?.slug || title || "");
  const statusRaw = text(payload.status);
  const status: Status =
    payload.status === undefined && existing
      ? existing.status
      : statusRaw === "published"
        ? "published"
        : statusRaw === "deactivated"
          ? "deactivated"
          : "draft";
  let summary = optionalText(payload.summary)?.trim() ?? existing?.summary ?? "";
  const seoTitle = clean(optionalText(payload.seoTitle) ?? optionalText(payload.seo_title) ?? existing?.seo_title ?? "");
  const seoDescription = clean(
    optionalText(payload.seoDescription) ?? optionalText(payload.seo_description) ?? existing?.seo_description ?? "",
  );
  const seoKeywords = clean(
    optionalText(payload.seoKeywords) ?? optionalText(payload.seo_keywords) ?? existing?.seo_keywords ?? "",
  );
  const canonicalUrl = clean(
    optionalText(payload.canonicalUrl) ?? optionalText(payload.canonical_url) ?? existing?.canonical_url ?? "",
  );
  const priorBody = existing?.body as Json | undefined;
  const socialTitle = clean(
    optionalText(payload.socialTitle) ?? optionalText(payload.social_title) ?? text(priorBody?.socialTitle),
  );
  const socialDescription = clean(
    optionalText(payload.socialDescription) ??
      optionalText(payload.social_description) ??
      text(priorBody?.socialDescription),
  );

  if (!title) return { error: "title is required.", status: 400 };
  if (!slug) return { error: "slug is required.", status: 400 };
  if (canonicalUrl && !/^https?:\/\//i.test(canonicalUrl)) {
    return { error: "canonicalUrl should start with https://.", status: 400 };
  }
  const clash = await slugConflicts(kind, slug, regions, existing?.id ?? null);
  if (clash.length) {
    return { error: `That slug is already used in: ${clash.map(regionLabel).join(", ")}.`, status: 409 };
  }

  const topicName = text(payload.topic).trim() || text(payload.category).trim();
  const topicIdRaw =
    payload.topicId !== undefined && payload.topicId !== null
      ? String(payload.topicId)
      : payload.topic_id !== undefined && payload.topic_id !== null
        ? String(payload.topic_id)
        : existing?.topic_id
          ? String(existing.topic_id)
          : "";
  const topic = await resolveTopic(topicIdRaw, topicName);
  if ("error" in topic) return { error: topic.error, status: 400 };
  if (!topic.topicId && kind !== "event") return { error: "topic or topicId is required.", status: 400 };

  let coverId = existing?.cover_id ?? null;
  let fileId = existing?.file_id ?? null;
  let retire: number | null = null;
  let retireFile: number | null = null;

  if ("cover" in payload) {
    if (payload.cover === null || boolish(payload.removeCover) || boolish(payload.remove_cover)) {
      retire = coverId;
      coverId = null;
    } else {
      const cover = await readBinary(payload.cover);
      if ("error" in cover) return { error: cover.error, status: 400 };
      if ("id" in cover) {
        if (coverId && coverId !== cover.id) retire = coverId;
        coverId = cover.id;
      }
    }
  }

  if (kind === "whitepaper" && ("file" in payload || boolish(payload.removeFile) || boolish(payload.remove_file))) {
    if (payload.file === null || boolish(payload.removeFile) || boolish(payload.remove_file)) {
      retireFile = fileId;
      fileId = null;
    } else {
      const file = await readBinary(payload.file);
      if ("error" in file) return { error: file.error, status: 400 };
      if ("id" in file) {
        if (fileId && fileId !== file.id) retireFile = fileId;
        fileId = file.id;
      }
    }
  }

  const authorIdRaw = payload.authorId ?? payload.author_id;
  const authorId =
    kind === "blog" && authorIdRaw !== undefined && authorIdRaw !== null && String(authorIdRaw) !== ""
      ? Number(authorIdRaw)
      : kind === "blog"
        ? (existing?.author_id ?? null)
        : null;
  if (kind === "blog" && authorId !== null && !Number.isInteger(authorId)) {
    return { error: "authorId must be a user id.", status: 400 };
  }

  const publishedRaw =
    optionalText(payload.publishedAt) || optionalText(payload.published_at) || optionalText(payload.published) || "";
  const start = text(payload.start).trim() || text(priorBody?.start).trim();
  const end = text(payload.end).trim() || text(priorBody?.end).trim();
  const dates = text(payload.dates).trim();
  const place = text(payload.place).trim();
  const city = text(payload.city).trim();
  const register = text(payload.register).trim();
  const tagline = text(payload.tagline).trim();
  const bodyHtml = sanitizeHtml(text(payload.html) || text(payload.body));
  const introHtml = sanitizeHtml(text(payload.introHtml) || text(payload.intro));
  const descriptionHtml = sanitizeHtml(text(payload.descriptionHtml) || text(payload.description));
  const highlights = highlightsFrom(payload);
  const publishedAt =
    kind === "event" && start
      ? `${start}T12:00:00.000Z`
      : publishedRaw
        ? publishedRaw.includes("T")
          ? publishedRaw
          : `${publishedRaw.slice(0, 10)}T12:00:00.000Z`
        : existing?.published_at.toISOString() || new Date().toISOString();

  if (kind === "event") summary = plainFromHtml(descriptionHtml) || tagline || summary;
  if (kind === "whitepaper" && !summary) summary = plainFromHtml(introHtml);

  const coverRemoved = coverId === null && Boolean(existing?.cover_id || existing?.body.cover_removed === "1");
  const coverAlt = clean(optionalText(payload.coverAlt) ?? optionalText(payload.cover_alt) ?? text(priorBody?.coverAlt));
  const input: EntryInput = {
    kind,
    slug,
    title,
    status,
    regions,
    summary,
    category: topic.category,
    topicId: topic.topicId,
    authorId: kind === "blog" ? authorId : null,
    coverId,
    fileId: kind === "whitepaper" ? fileId : null,
    publishedAt,
    seoTitle,
    seoDescription,
    seoKeywords,
    canonicalUrl,
    body:
      kind === "blog"
        ? {
            html: isEmptyHtml(bodyHtml) ? text(priorBody?.html) : bodyHtml,
            authorName: authorId ? "" : text(payload.authorName) || text(payload.author_name) || text(priorBody?.authorName) || "AptaCloud",
            readTime: readTimeForHtml(bodyHtml || text(priorBody?.html) || summary),
            published: publishedAt,
            modified: new Date().toISOString(),
            ...(coverAlt ? { coverAlt } : {}),
            ...(socialTitle ? { socialTitle } : {}),
            ...(socialDescription ? { socialDescription } : {}),
            ...(coverRemoved ? { cover_removed: "1" } : {}),
          }
        : kind === "whitepaper"
          ? {
              introHtml: isEmptyHtml(introHtml) ? text(priorBody?.introHtml) : introHtml,
              intro: Array.isArray(existing?.body.intro) ? existing.body.intro : [],
              highlightsTitle: text(payload.highlightsTitle) || "Key highlights",
              highlights: highlights.length
                ? highlights
                : Array.isArray(existing?.body.highlights)
                  ? (existing.body.highlights as { title: string; body: string }[])
                  : [],
              ...(coverAlt ? { coverAlt } : {}),
              ...(coverRemoved ? { cover_removed: "1" } : {}),
            }
          : {
              tagline: tagline || text(priorBody?.tagline) || summary,
              description: isEmptyHtml(descriptionHtml) ? (priorBody?.description ?? "") : descriptionHtml,
              start,
              end,
              dates: dates || text(priorBody?.dates) || [start, end].filter(Boolean).join(" – "),
              place: place || text(priorBody?.place),
              city: city || text(priorBody?.city),
              register: register || text(priorBody?.register),
              ...(coverAlt ? { coverAlt } : {}),
              ...(coverRemoved ? { cover_removed: "1" } : {}),
            },
  };

  let id: number;
  try {
    id = await saveEntry(existing?.id ?? null, input);
  } catch (error) {
    if (error instanceof SlugTakenError) {
      return { error: `That slug is already used in: ${error.regions.map(regionLabel).join(", ")}.`, status: 409 };
    }
    throw error;
  }
  await releaseMedia(retire);
  await releaseMedia(retireFile);
  const saved = await entryById(id);
  if (!saved) return { error: "Could not load the saved entry.", status: 500 };
  return { ok: true, entry: entryToJson(saved) };
};

export const removeContent = async (
  kind: Kind,
  id: number,
  key: ApiKeyRow,
): Promise<{ ok: true } | { error: string; status: number }> => {
  const actor = keyActor(key);
  const existing = await entryById(id);
  if (!existing || existing.kind !== kind || !canSeeEntry(actor, existing.regions)) {
    return { error: "Not found.", status: 404 };
  }
  if (!canDeleteEntry(actor, existing.regions)) {
    return {
      error: "This entry is also published to regions this API key cannot use. Remove those regions from it instead of deleting.",
      status: 403,
    };
  }
  await deleteEntries(kind, [existing.id], keyRegions(key).length === REGION_IDS.length ? null : keyRegions(key));
  return { ok: true };
};

export const highlightsTextFrom = formatHighlights;
