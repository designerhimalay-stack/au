/* Astro's dev server keeps .env on import.meta.env and does not copy it onto
   process.env. Railway sets the real process environment at runtime, so that
   one wins when both are present. */

const file = import.meta.env as unknown as Record<string, string | undefined>;

const fromFile = {
  DATABASE_URL: file.DATABASE_URL,
  CMS_ADMIN_EMAIL: file.CMS_ADMIN_EMAIL,
  CMS_ADMIN_PASSWORD: file.CMS_ADMIN_PASSWORD,
  DATABASE_SSL: file.DATABASE_SSL,
  /* Railway Bucket (Variable Reference preset / Credentials tab). */
  BUCKET: file.BUCKET,
  ACCESS_KEY_ID: file.ACCESS_KEY_ID,
  SECRET_ACCESS_KEY: file.SECRET_ACCESS_KEY,
  ENDPOINT: file.ENDPOINT,
  REGION: file.REGION,
  /* "true" / "false": older Railway buckets need path-style addressing. */
  S3_FORCE_PATH_STYLE: file.S3_FORCE_PATH_STYLE,
  /* AWS SDK-style aliases if the Railway preset uses those names. */
  AWS_S3_BUCKET: file.AWS_S3_BUCKET,
  AWS_ACCESS_KEY_ID: file.AWS_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY: file.AWS_SECRET_ACCESS_KEY,
  AWS_ENDPOINT_URL: file.AWS_ENDPOINT_URL,
  AWS_REGION: file.AWS_REGION,
  /* Optional local override when the bucket is not configured. */
  CMS_MEDIA_DIR: file.CMS_MEDIA_DIR,
  /* "0" turns off the in-app site rebuild (the Publish button then only records what changed). */
  CMS_REBUILD: file.CMS_REBUILD,
};

export const cmsEnv = (name: keyof typeof fromFile): string | undefined => {
  const live = process.env[name]?.trim();
  if (live) return live;
  const stored = fromFile[name]?.trim();
  return stored || undefined;
};
