import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { cmsEnv } from "@/cms/env";

/* Railway Bucket (S3-compatible) for CMS uploads. When bucket env vars are
   missing, files land under .data/media/ so local dev still works. */

export type BucketConfig = {
  bucket: string;
  region: string;
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
};

/** Current Railway / Tigris S3 API host (Credentials tab). */
const TIGRIS_API = "https://t3.storageapi.dev";

const storageEndpoint = (raw?: string): string | undefined => {
  const value = raw?.trim();
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value)) {
    /* Older dashboard copies pointed at t3.storage.dev; the live API is storageapi.dev. */
    return value.replace(/\/+$/, "").replace(/t3\.storage\.dev$/i, "t3.storageapi.dev");
  }
  if (/tigris|storageapi|storage\.dev/i.test(value)) return TIGRIS_API;
  return undefined;
};

/** Older Railway buckets need path-style; newer ones use virtual-hosted. Override with S3_FORCE_PATH_STYLE. */
const pathStyleFor = (endpoint: string): boolean => {
  const forced = (cmsEnv("S3_FORCE_PATH_STYLE") || process.env.S3_PATH_STYLE || "").trim().toLowerCase();
  if (forced === "1" || forced === "true" || forced === "yes") return true;
  if (forced === "0" || forced === "false" || forced === "no") return false;
  /* Regional Railway gateways historically required path-style. */
  return /storage\.railway\.app/i.test(endpoint);
};

export const bucketConfig = (): BucketConfig | null => {
  const bucket = cmsEnv("BUCKET") || cmsEnv("AWS_S3_BUCKET");
  const accessKeyId = cmsEnv("ACCESS_KEY_ID") || cmsEnv("AWS_ACCESS_KEY_ID");
  const secretAccessKey = cmsEnv("SECRET_ACCESS_KEY") || cmsEnv("AWS_SECRET_ACCESS_KEY");
  const endpoint = storageEndpoint(cmsEnv("ENDPOINT") || cmsEnv("AWS_ENDPOINT_URL"));
  const region = cmsEnv("REGION") || cmsEnv("AWS_REGION") || "auto";
  if (!bucket || !accessKeyId || !secretAccessKey || !endpoint) return null;
  return {
    bucket,
    region,
    endpoint,
    accessKeyId,
    secretAccessKey,
    forcePathStyle: pathStyleFor(endpoint),
  };
};

export const storageReady = (): boolean => Boolean(bucketConfig());

const localRoot = (): string => cmsEnv("CMS_MEDIA_DIR") || join(process.cwd(), ".data", "media");

let client: S3Client | null = null;
let clientPathStyle: boolean | null = null;

const s3 = (forcePathStyle: boolean): S3Client => {
  const cfg = bucketConfig();
  if (!cfg) throw new Error("Object storage is not configured.");
  if (!client || clientPathStyle !== forcePathStyle) {
    client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
      forcePathStyle,
    });
    clientPathStyle = forcePathStyle;
  }
  return client;
};

export const mediaObjectKey = (id: number, name: string): string => {
  const base = name
    .replace(/[^\w.\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `media/${id}/${base || "file"}`;
};

const localPath = (key: string): string => join(localRoot(), ...key.split("/"));

const putOnce = async (cfg: BucketConfig, key: string, bytes: Buffer, mime: string, pathStyle: boolean) => {
  await s3(pathStyle).send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
      Body: bytes,
      ContentType: mime || "application/octet-stream",
    }),
  );
};

const looksLikeAddressingError = (error: unknown): boolean => {
  const name = error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : "";
  const message = error instanceof Error ? error.message : String(error);
  return /NoSuchBucket|PermanentRedirect|TemporaryRedirect|UnknownError|ENOTFOUND|getaddrinfo/i.test(
    `${name} ${message}`,
  );
};

export const putMediaObject = async (key: string, bytes: Buffer, mime: string): Promise<void> => {
  const cfg = bucketConfig();
  if (cfg) {
    try {
      await putOnce(cfg, key, bytes, mime, cfg.forcePathStyle);
      return;
    } catch (first) {
      /* Bucket age varies: retry once with the other URL style. */
      if (!looksLikeAddressingError(first)) throw first;
      await putOnce(cfg, key, bytes, mime, !cfg.forcePathStyle);
      return;
    }
  }
  /* Railway disks are ephemeral - refuse silent local fallback in production. */
  if (process.env.RAILWAY_ENVIRONMENT) {
    throw new Error(
      "Object storage is not configured. Set BUCKET, ACCESS_KEY_ID, SECRET_ACCESS_KEY, and ENDPOINT on the web service.",
    );
  }
  const path = localPath(key);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
};

export const getMediaObject = async (key: string): Promise<Buffer> => {
  const cfg = bucketConfig();
  if (cfg) {
    const tryGet = async (pathStyle: boolean) => {
      const out = await s3(pathStyle).send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
      const body = out.Body;
      if (!body) throw new Error(`Empty object: ${key}`);
      const chunks: Buffer[] = [];
      for await (const chunk of body as AsyncIterable<Uint8Array>) {
        chunks.push(Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    };
    try {
      return await tryGet(cfg.forcePathStyle);
    } catch (first) {
      if (!looksLikeAddressingError(first)) throw first;
      return await tryGet(!cfg.forcePathStyle);
    }
  }
  return readFile(localPath(key));
};

export const deleteMediaObject = async (key: string): Promise<void> => {
  const cfg = bucketConfig();
  if (cfg) {
    try {
      await s3(cfg.forcePathStyle).send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
    } catch {
      try {
        await s3(!cfg.forcePathStyle).send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
      } catch {
        /* Missing objects are fine when cleaning up. */
      }
    }
    return;
  }
  try {
    await unlink(localPath(key));
  } catch {
    /* ignore */
  }
};
