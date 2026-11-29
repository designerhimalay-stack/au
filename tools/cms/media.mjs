// Reads one CMS media row (bytes in Postgres, or an object in the Railway Bucket) for the
// build-time pull. The admin app (cms/src/cms/storage.ts) writes these; keep the endpoint and
// path-style rules in step with it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const env = (...names) => names.map((n) => process.env[n]?.trim()).find(Boolean);

const endpointOf = (raw) => {
  const value = raw?.trim();
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value)) return value.replace(/\/+$/, "").replace(/t3\.storage\.dev$/i, "t3.storageapi.dev");
  if (/tigris|storageapi|storage\.dev/i.test(value)) return "https://t3.storageapi.dev";
  return undefined;
};

const bucketConfig = () => {
  const bucket = env("BUCKET", "AWS_S3_BUCKET");
  const accessKeyId = env("ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID");
  const secretAccessKey = env("SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY");
  const endpoint = endpointOf(env("ENDPOINT", "AWS_ENDPOINT_URL"));
  if (!bucket || !accessKeyId || !secretAccessKey || !endpoint) return null;
  const forced = (env("S3_FORCE_PATH_STYLE", "S3_PATH_STYLE") || "").toLowerCase();
  const forcePathStyle = ["1", "true", "yes"].includes(forced)
    ? true
    : ["0", "false", "no"].includes(forced)
      ? false
      : /storage\.railway\.app/i.test(endpoint);
  return { bucket, endpoint, accessKeyId, secretAccessKey, forcePathStyle, region: env("REGION", "AWS_REGION") || "auto" };
};

const fromBucket = async (key) => {
  const cfg = bucketConfig();
  if (!cfg) {
    const local = join(env("CMS_MEDIA_DIR") || join(process.cwd(), ".data", "media"), ...key.split("/"));
    if (existsSync(local)) return readFileSync(local);
    throw new Error(`No object storage configured and no local copy of ${key}`);
  }
  const { S3Client, GetObjectCommand } = await import("@aws-sdk/client-s3");
  const get = async (forcePathStyle) => {
    const client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
      forcePathStyle,
    });
    const out = await client.send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
    const chunks = [];
    for await (const chunk of out.Body) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  };
  try {
    return await get(cfg.forcePathStyle);
  } catch (first) {
    if (!/NoSuchBucket|PermanentRedirect|TemporaryRedirect|UnknownError|ENOTFOUND|getaddrinfo/i.test(`${first?.name} ${first?.message}`)) throw first;
    return get(!cfg.forcePathStyle);
  }
};

export const mediaBytes = async (row) => {
  if (row.storage_key) return fromBucket(row.storage_key);
  if (row.bytes) return Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes);
  throw new Error(`Media ${row.id} has no data`);
};

export const writeOnce = (file, bytes) => {
  if (existsSync(file)) return false;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  return true;
};
