import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const siteSettingsMock = vi.fn();
vi.mock("../data/site-settings", () => ({
  siteSettings: siteSettingsMock,
  businessEmailsOnly: vi.fn(),
}));

function makeRequest(body: Record<string, unknown>) {
  return new Request("http://localhost/api/lead", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: "http://localhost", host: "localhost" },
    body: JSON.stringify(body),
  });
}

const BASE_BODY = {
  name: "Jane Doe",
  email: "jane@aptacloud.com",
  message: "Tell me more",
  "form-name": "AC-Contact Us",
  rendered_at: Date.now() - 3000,
  interacted: "1",
};

describe("POST /api/lead field enforcement", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.OERP_LEAD_API_KEY = "test-key";
    siteSettingsMock.mockReset();
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => "" });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    delete process.env.OERP_LEAD_API_KEY;
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("returns 400 when the name is missing, without reaching the webhook", async () => {
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, name: "" }) } as never);
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("name");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a visible 400 error, not a fake success, when submitted too soon after render", async () => {
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, rendered_at: Date.now() - 500 }) } as never);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.ok).toBe(false);
    expect(data.code).toBe("too_fast");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a visible 400 error, not a fake success, when there is no sign of real browser interaction", async () => {
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, interacted: "" }) } as never);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.ok).toBe(false);
    expect(data.code).toBe("no_interaction");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still accepts the lead when a legacy cached page sends the old hidden website field", async () => {
    siteSettingsMock.mockResolvedValue({ businessEmailsOnly: false, phoneMandatory: false, companyNameRequired: false, enquiryDetailMandatory: false });
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, website: "http://spam.example" }) } as never);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a free email domain with 422 business_email_required when that flag is on", async () => {
    siteSettingsMock.mockResolvedValue({ businessEmailsOnly: true, phoneMandatory: false, companyNameRequired: false, enquiryDetailMandatory: false });
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, email: "jane@gmail.com" }) } as never);
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.code).toBe("business_email_required");
    expect(data.field).toBe("email");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a missing phone number with 422 phone_required when phone is mandatory", async () => {
    siteSettingsMock.mockResolvedValue({ businessEmailsOnly: false, phoneMandatory: true, companyNameRequired: false, enquiryDetailMandatory: false });
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, company: "Acme" }) } as never);
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.code).toBe("phone_required");
    expect(data.field).toBe("phone");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an implausible phone number with 422 phone_invalid even when phone is optional", async () => {
    siteSettingsMock.mockResolvedValue({ businessEmailsOnly: false, phoneMandatory: false, companyNameRequired: false, enquiryDetailMandatory: false });
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, phone: "123" }) } as never);
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.code).toBe("phone_invalid");
    expect(data.field).toBe("phone");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a formatted, valid phone number when phone is mandatory", async () => {
    siteSettingsMock.mockResolvedValue({ businessEmailsOnly: false, phoneMandatory: true, companyNameRequired: false, enquiryDetailMandatory: false });
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, phone: "+1 (972) 928-2341" }) } as never);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a missing company name with 422 company_required when required", async () => {
    siteSettingsMock.mockResolvedValue({ businessEmailsOnly: false, phoneMandatory: false, companyNameRequired: true, enquiryDetailMandatory: false });
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest(BASE_BODY) } as never);
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.code).toBe("company_required");
    expect(data.field).toBe("company");
  });

  it("rejects a missing message with 422 message_required when required", async () => {
    siteSettingsMock.mockResolvedValue({ businessEmailsOnly: false, phoneMandatory: false, companyNameRequired: false, enquiryDetailMandatory: true });
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, message: "" }) } as never);
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.code).toBe("message_required");
    expect(data.field).toBe("message");
  });

  it("accepts an empty company, phone and message when none of those are required", async () => {
    siteSettingsMock.mockResolvedValue({ businessEmailsOnly: false, phoneMandatory: false, companyNameRequired: false, enquiryDetailMandatory: false });
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: makeRequest({ ...BASE_BODY, message: "" }) } as never);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
