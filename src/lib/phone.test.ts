import { describe, expect, it } from "vitest";
import { isValidPhone } from "./phone";

describe("isValidPhone", () => {
  it("accepts a plain 10-digit number", () => {
    expect(isValidPhone("9876543210")).toBe(true);
  });

  it("accepts formatting: spaces, parens, dots and dashes", () => {
    expect(isValidPhone("+1 (972) 928-2341")).toBe(true);
    expect(isValidPhone("91 98180 50070")).toBe(true);
    expect(isValidPhone("972.928.2341")).toBe(true);
  });

  it("accepts an optional leading +", () => {
    expect(isValidPhone("+919818050070")).toBe(true);
  });

  it("rejects fewer than 7 digits", () => {
    expect(isValidPhone("123456")).toBe(false);
  });

  it("rejects more than 15 digits", () => {
    expect(isValidPhone("1234567890123456")).toBe(false);
  });

  it("rejects letters", () => {
    expect(isValidPhone("call-me-maybe")).toBe(false);
  });

  it("rejects an empty string", () => {
    expect(isValidPhone("")).toBe(false);
  });

  it("rejects a + in the middle", () => {
    expect(isValidPhone("972+9282341")).toBe(false);
  });
});
