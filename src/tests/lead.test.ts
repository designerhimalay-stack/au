import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const settingsMock = vi.hoisted(() => ({ siteSettings: vi.fn() }));
vi.mock("../data/site-settings", () => settingsMock);

const flags = (businessEmailsOnly: boolean) => ({
  businessEmailsOnly,
  phoneMandatory: false,
  companyNameRequired: false,
  enquiryDetailMandatory: false,
});

describe("POST /api/lead business-email enforcement", () => {
  const body = (email: string) =>
    JSON.stringify({
      name: "Jane Doe",
      email,
      message: "Hello, I would like to talk about a project.",
      "form-name": "AC-Contact Us",
      rendered_at: Date.now() - 3000,
      interacted: "1",
    });

  const request = (email: string) =>
    new Request("https://example.com/api/lead", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://example.com", host: "example.com" },
      body: body(email),
    });

  beforeEach(() => {
    process.env.OERP_LEAD_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.resetModules();
    delete process.env.OERP_LEAD_API_KEY;
  });

  it("rejects a generic domain when the toggle is on", async () => {
    settingsMock.siteSettings.mockResolvedValue(flags(true));
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: request("person@gmail.com") } as never);
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.code).toBe("business_email_required");
  });

  it("accepts a business domain when the toggle is on", async () => {
    settingsMock.siteSettings.mockResolvedValue(flags(true));
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: request("jane@acme-consulting.com") } as never);
    expect(res.status).toBe(200);
  });

  it("accepts a generic domain when the toggle is off", async () => {
    settingsMock.siteSettings.mockResolvedValue(flags(false));
    const { POST } = await import("../pages/api/lead");
    const res = await POST({ request: request("person@gmail.com") } as never);
    expect(res.status).toBe(200);
  });
});
