import { describe, expect, it } from "vitest";
import { commentDate } from "./comment-date";

describe("commentDate", () => {
  it("renders a plain date in the region's zone", () => {
    expect(commentDate("2026-12-02T12:00:00.000Z", "en-US", "America/Chicago")).toBe("December 2, 2026");
  });

  // The bug this guards: a comment left in the US evening is the same calendar day for the
  // region's readers, but a UTC pin printed the next day (client report, 2026-12-01). Chicago
  // crosses the UTC midnight at 06:00Z.
  it("keeps a US evening comment on its own calendar day", () => {
    expect(commentDate("2026-12-02T01:54:47.016Z", "en-US", "America/Chicago")).toBe("December 1, 2026");
    expect(commentDate("2026-12-02T05:59:59.000Z", "en-US", "America/Chicago")).toBe("December 1, 2026");
    expect(commentDate("2026-12-02T06:00:00.000Z", "en-US", "America/Chicago")).toBe("December 2, 2026");
    expect(commentDate("2026-12-02T23:59:59.000Z", "en-US", "America/Chicago")).toBe("December 2, 2026");
  });

  // The server (UTC on Railway) and a visitor's browser used to render different text, which React
  // reports as a hydration mismatch (error #418). An explicit zone pins both sides to the same
  // text, whatever the machine's own time zone.
  it("does not depend on the machine's time zone", () => {
    expect(commentDate("2026-12-02T01:54:47.016Z", "en-US", "America/Chicago")).toBe("December 1, 2026");
  });

  it("honours each region's zone and locale", () => {
    expect(commentDate("2026-12-02T12:00:00.000Z", "en-IN", "Asia/Kolkata")).toBe("2 December 2026");
    expect(commentDate("2026-12-02T12:00:00.000Z", "en-AU", "Australia/Sydney")).toBe("2 December 2026");
    expect(commentDate("2026-12-02T01:54:47.016Z", "en-AE", "Asia/Dubai")).toBe("2 December 2026");
  });
});
