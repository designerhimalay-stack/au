import { describe, expect, it } from "vitest";
import { TITLE_MAX, titledWithin } from "./seo-title";

describe("titledWithin", () => {
  it("keeps the full brand and section when it fits", () => {
    const t = titledWithin("What is RPA", "AptaCloud", "Blog");
    expect(t).toBe("What is RPA | AptaCloud Blog");
    expect(t.length).toBeLessThanOrEqual(TITLE_MAX);
  });

  it("drops the section when the section would push it over", () => {
    // 48 + " | AptaCloud" = 60 fits, + " Blog" = 65 does not.
    const title = "A".repeat(48);
    expect(titledWithin(title, "AptaCloud", "Blog")).toBe(`${title} | AptaCloud`);
  });

  it("drops the brand too when even that is too long", () => {
    const title = "A".repeat(TITLE_MAX);
    expect(titledWithin(title, "AptaCloud", "Blog")).toBe(title);
  });

  it("never truncates a title that is already too long", () => {
    const title = "A".repeat(120);
    const t = titledWithin(title, "AptaCloud", "Blog");
    expect(t).toBe(title);
    expect(t.length).toBe(120);
  });

  it("trims surrounding space before measuring", () => {
    expect(titledWithin("  Short title  ", "AptaCloud", "Blog")).toBe("Short title | AptaCloud Blog");
  });

  it("honours a custom max", () => {
    expect(titledWithin("What is RPA", "AptaCloud", "Blog", 20)).toBe("What is RPA");
  });
});
