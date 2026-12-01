import { describe, expect, it } from "vitest";
import { emailDomain, isBusinessEmail, isGenericEmailDomain } from "./business-email";

describe("emailDomain", () => {
  it("returns the part after the last @", () => {
    expect(emailDomain("person@company.com")).toBe("company.com");
  });

  it("lowercases and trims", () => {
    expect(emailDomain(" Person@Company.COM ")).toBe("company.com");
  });

  it("is empty with no @", () => {
    expect(emailDomain("not-an-email")).toBe("");
  });
});

describe("isGenericEmailDomain / isBusinessEmail", () => {
  it("rejects well-known free webmail domains", () => {
    for (const email of ["a@gmail.com", "a@yahoo.com", "a@outlook.com", "a@hotmail.com", "a@icloud.com", "a@aol.com"]) {
      expect(isGenericEmailDomain(email)).toBe(true);
      expect(isBusinessEmail(email)).toBe(false);
    }
  });

  it("rejects regional free webmail domains", () => {
    for (const email of ["a@yahoo.co.in", "a@rediffmail.com", "a@bigpond.com", "a@yahoo.com.au", "a@eim.ae"]) {
      expect(isBusinessEmail(email)).toBe(false);
    }
  });

  it("rejects disposable domains", () => {
    for (const email of ["a@mailinator.com", "a@guerrillamail.com", "a@10minutemail.com", "a@yopmail.com"]) {
      expect(isBusinessEmail(email)).toBe(false);
    }
  });

  it("accepts business domains", () => {
    for (const email of ["jane@aptacloud.com", "ceo@otssolutions.com", "person@acme-industries.io"]) {
      expect(isGenericEmailDomain(email)).toBe(false);
      expect(isBusinessEmail(email)).toBe(true);
    }
  });

  it("matches a generic domain used as a subdomain", () => {
    expect(isGenericEmailDomain("a@mail.yahoo.com")).toBe(true);
    expect(isGenericEmailDomain("a@mx.gmail.com")).toBe(true);
  });

  it("does not treat a business domain that merely contains a generic word as generic", () => {
    expect(isGenericEmailDomain("a@gmail.com.security-consulting.io")).toBe(false);
    expect(isBusinessEmail("a@mygmailservices.com")).toBe(true);
  });

  it("is case-insensitive and tolerates surrounding whitespace", () => {
    expect(isBusinessEmail(" Person@GMAIL.com ")).toBe(false);
    expect(isBusinessEmail("Person@Aptacloud.COM")).toBe(true);
  });

  it("ignores plus-addressing in the local part", () => {
    expect(isBusinessEmail("person+newsletter@gmail.com")).toBe(false);
    expect(isBusinessEmail("person+team@aptacloud.com")).toBe(true);
  });

  it("treats an address with no domain as not a business email", () => {
    expect(isBusinessEmail("not-an-email")).toBe(false);
  });

  it("rejects a domain merged in from jg-website", () => {
    expect(isBusinessEmail("a@comcast.net")).toBe(false);
    expect(isBusinessEmail("a@btinternet.com")).toBe(false);
  });

  it("rejects a disposable brand fragment on a TLD not in the domain list", () => {
    expect(isGenericEmailDomain("a@yopmail.xyz")).toBe(true);
    expect(isGenericEmailDomain("a@mailinator.co")).toBe(true);
    expect(isBusinessEmail("a@tempmail.example-not-real-tld")).toBe(false);
  });

  it("does not treat a brand fragment as generic when it's only a substring of a label", () => {
    expect(isGenericEmailDomain("a@mytempmailservice.com")).toBe(false);
  });

  it("rejects reserved/placeholder domains", () => {
    for (const email of ["a@example.com", "a@test.com", "a@mycompany.com", "a@noreply.com"]) {
      expect(isBusinessEmail(email)).toBe(false);
    }
  });

  it("rejects reserved TLDs regardless of the domain label", () => {
    for (const email of ["a@foo.test", "a@bar.example", "a@baz.invalid", "a@site.local"]) {
      expect(isBusinessEmail(email)).toBe(false);
    }
  });

  it("does not treat 'test' as reserved unless it's the TLD itself", () => {
    expect(isBusinessEmail("a@testco.com")).toBe(true);
  });
});
