import { describe, expect, it } from "vitest";
import { commentDate } from "./comment-date";

describe("commentDate", () => {
  it("renders a plain date", () => {
    expect(commentDate("2026-12-02T12:00:00.000Z", "en-US")).toBe("December 2, 2026");
  });

  // The bug this guards: a timestamp that is one calendar day in UTC and the day before in the
  // Americas. The server (UTC on Railway) and a visitor's browser used to render different text,
  // which React reports as a hydration mismatch (error #418).
  it("does not depend on the machine's time zone", () => {
    expect(commentDate("2026-12-02T01:54:47.016Z", "en-US")).toBe("December 2, 2026");
    expect(commentDate("2026-12-02T23:59:59.000Z", "en-US")).toBe("December 2, 2026");
  });

  it("keeps a UTC midnight on its own date", () => {
    expect(commentDate("2026-12-02T00:00:00.000Z", "en-US")).toBe("December 2, 2026");
  });

  it("honours the region's locale", () => {
    expect(commentDate("2026-12-02T12:00:00.000Z", "en-IN")).toBe("2 December 2026");
    expect(commentDate("2026-12-02T12:00:00.000Z", "en-AU")).toBe("2 December 2026");
  });
});
