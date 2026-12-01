// Reads this region's per-form-field rules straight from the admin's Postgres database, on
// request. Server-only: used by the lead endpoint and the public settings endpoint, never
// by a client component.
//
// Cached for about 60 seconds so a toggle in the admin takes effect quickly without a
// database read on every request. With no DATABASE_URL, or if the database cannot be
// reached, every flag defaults to on (the safer, more-validated default).
//
// The admin (cms/) runs in this same Node process (see tools/serve-dist.mjs), but is a
// separate Astro build with its own copy of this module, so it cannot import this file's
// exports. Instead it reaches into `globalThis.__aptaSettingsCache` directly by this same
// key, straight after it saves a region's settings, so the new values are read on the very
// next request instead of waiting out the TTL below.
import { REGION } from "@/brand/regions";

const TTL_MS = 60_000;

export type SiteFlags = {
  businessEmailsOnly: boolean;
  phoneMandatory: boolean;
  companyNameRequired: boolean;
  enquiryDetailMandatory: boolean;
};

const DEFAULT_FLAGS: SiteFlags = {
  businessEmailsOnly: true,
  phoneMandatory: true,
  companyNameRequired: true,
  enquiryDetailMandatory: true,
};

type PgModule = typeof import("pg");
type PgPool = InstanceType<PgModule["default"]["Pool"]>;

const g = globalThis as {
  __aptaSettingsPool?: PgPool;
  __aptaSettingsCache?: Map<string, { at: number; value: SiteFlags }>;
};

const pool = async (url: string): Promise<PgPool> => {
  if (g.__aptaSettingsPool) return g.__aptaSettingsPool;
  const { default: pg } = await import("pg");
  let local = false;
  try {
    const host = new URL(url).hostname;
    local = host === "localhost" || host === "127.0.0.1";
  } catch {
    /* an unparsable URL fails on connect below */
  }
  g.__aptaSettingsPool = new pg.Pool({
    connectionString: url,
    max: 4,
    connectionTimeoutMillis: 4000,
    ssl: local || process.env.DATABASE_SSL === "0" ? undefined : { rejectUnauthorized: false },
  });
  return g.__aptaSettingsPool;
};

/** This region's form-field rules. Every flag defaults to true (on) when it cannot be read. */
export async function siteSettings(): Promise<SiteFlags> {
  const url = process.env.DATABASE_URL;
  if (!url) return DEFAULT_FLAGS;

  const cache = (g.__aptaSettingsCache ??= new Map());
  const hit = cache.get(REGION.id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  try {
    const { rows } = await (await pool(url)).query<{
      business_emails_only: boolean;
      phone_mandatory: boolean;
      company_name_required: boolean;
      enquiry_detail_mandatory: boolean;
    }>(
      "SELECT business_emails_only, phone_mandatory, company_name_required, enquiry_detail_mandatory FROM site_settings WHERE region = $1",
      [REGION.id],
    );
    const row = rows[0];
    const value: SiteFlags = row
      ? {
          businessEmailsOnly: row.business_emails_only,
          phoneMandatory: row.phone_mandatory,
          companyNameRequired: row.company_name_required,
          enquiryDetailMandatory: row.enquiry_detail_mandatory,
        }
      : DEFAULT_FLAGS;
    cache.set(REGION.id, { at: Date.now(), value });
    return value;
  } catch (error) {
    console.error("Could not read site settings from the database:", error instanceof Error ? error.message : error);
    return hit?.value ?? DEFAULT_FLAGS;
  }
}

/** Shorthand for just the "business emails only" flag (the lead endpoint's main gate). */
export async function businessEmailsOnly(): Promise<boolean> {
  return (await siteSettings()).businessEmailsOnly;
}
