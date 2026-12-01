import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const queryMock = vi.fn();
vi.mock("pg", () => ({
  default: { Pool: vi.fn().mockImplementation(() => ({ query: queryMock })) },
}));

type SettingsGlobal = { __aptaSettingsCache?: Map<string, unknown>; __aptaSettingsPool?: unknown };
const clearGlobals = () => {
  delete (globalThis as SettingsGlobal).__aptaSettingsCache;
  delete (globalThis as SettingsGlobal).__aptaSettingsPool;
};

const row = (overrides: Partial<Record<string, boolean>> = {}) => ({
  business_emails_only: true,
  phone_mandatory: true,
  company_name_required: true,
  enquiry_detail_mandatory: true,
  ...overrides,
});

describe("site settings cache", () => {
  beforeEach(() => {
    process.env.DATABASE_URL = "postgres://localhost/test";
    queryMock.mockReset();
    clearGlobals();
  });

  afterEach(() => {
    delete process.env.DATABASE_URL;
    clearGlobals();
    vi.resetModules();
  });

  it("serves the cached value within the TTL instead of reading the database again", async () => {
    queryMock.mockResolvedValue({ rows: [row({ business_emails_only: false })] });
    const { businessEmailsOnly } = await import("../data/site-settings");
    expect(await businessEmailsOnly()).toBe(false);

    queryMock.mockResolvedValue({ rows: [row({ business_emails_only: true })] });
    expect(await businessEmailsOnly()).toBe(false);
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  it("picks up a new value immediately once the region's cache entry is cleared, as the admin save does", async () => {
    queryMock.mockResolvedValue({ rows: [row({ business_emails_only: false })] });
    const { businessEmailsOnly } = await import("../data/site-settings");
    const { REGION } = await import("../brand/regions");
    expect(await businessEmailsOnly()).toBe(false);

    queryMock.mockResolvedValue({ rows: [row({ business_emails_only: true })] });
    // The admin (cms/src/cms/db.ts setRegionSettings) runs in the same process and, after
    // saving, deletes this same region's entry from this same global key so the toggle takes
    // effect at once instead of waiting out the TTL.
    (globalThis as SettingsGlobal).__aptaSettingsCache?.delete(REGION.id);

    expect(await businessEmailsOnly()).toBe(true);
    expect(queryMock).toHaveBeenCalledTimes(2);
  });

  it("reads all four flags from the row, not just business_emails_only", async () => {
    queryMock.mockResolvedValue({
      rows: [{ business_emails_only: false, phone_mandatory: false, company_name_required: true, enquiry_detail_mandatory: false }],
    });
    const { siteSettings } = await import("../data/site-settings");
    expect(await siteSettings()).toEqual({
      businessEmailsOnly: false,
      phoneMandatory: false,
      companyNameRequired: true,
      enquiryDetailMandatory: false,
    });
  });

  it("defaults every flag to true when there is no row for the region", async () => {
    queryMock.mockResolvedValue({ rows: [] });
    const { siteSettings } = await import("../data/site-settings");
    expect(await siteSettings()).toEqual({
      businessEmailsOnly: true,
      phoneMandatory: true,
      companyNameRequired: true,
      enquiryDetailMandatory: true,
    });
  });

  it("defaults every flag to true with no DATABASE_URL, without querying", async () => {
    delete process.env.DATABASE_URL;
    const { siteSettings } = await import("../data/site-settings");
    expect(await siteSettings()).toEqual({
      businessEmailsOnly: true,
      phoneMandatory: true,
      companyNameRequired: true,
      enquiryDetailMandatory: true,
    });
    expect(queryMock).not.toHaveBeenCalled();
  });
});
