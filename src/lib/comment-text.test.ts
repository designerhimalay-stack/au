import { describe, expect, it } from "vitest";
import { BODY_MAX, checkComment, containsLink, stripHtml } from "./comment-text";

describe("stripHtml", () => {
  it("removes tags and keeps the text", () => {
    expect(stripHtml("<b>hello</b> there")).toBe("hello there");
  });

  it("removes a script tag and its brackets", () => {
    expect(stripHtml("hello <script>alert(1)</script> world")).toBe("hello alert(1) world");
  });

  it("neutralises a bare angle bracket", () => {
    expect(stripHtml("a < b and c > d")).toBe("a b and c d");
  });

  it("keeps line breaks but collapses long runs", () => {
    expect(stripHtml("plain\ntext\n\n\n\nmore")).toBe("plain\ntext\n\nmore");
  });
});

describe("containsLink", () => {
  it("catches a scheme", () => {
    expect(containsLink("visit https://spam.example for deals")).toBe(true);
    expect(containsLink("write to mailto:someone@example.com")).toBe(true);
  });

  it("catches a www host", () => {
    expect(containsLink("see www.spam.com")).toBe(true);
  });

  it("catches a bare domain", () => {
    expect(containsLink("buy now at cheap-pills.com")).toBe(true);
    expect(containsLink("a.com")).toBe(true);
  });

  it("leaves ordinary prose alone", () => {
    expect(containsLink("e.g. this is fine")).toBe(false);
    expect(containsLink("version 2.0 is out")).toBe(false);
    expect(containsLink("Mr. Smith wrote in")).toBe(false);
    expect(containsLink("Inc. is the company")).toBe(false);
    expect(containsLink("we are based in the US.")).toBe(false);
    expect(containsLink("asp.net is a framework")).toBe(false);
  });
});

describe("checkComment", () => {
  const good = { name: "Ada Lovelace", email: "ada@example.com", body: "This was useful, thank you." };

  it("accepts a normal comment", () => {
    const result = checkComment(good);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(good);
  });

  it("strips HTML from the name and body", () => {
    const result = checkComment({ ...good, name: "<i>Ada</i>", body: "Nice <b>work</b>" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual({ name: "Ada", email: "ada@example.com", body: "Nice work" });
  });

  it("rejects a missing name", () => {
    const result = checkComment({ ...good, name: "   " });
    expect(result).toEqual({ ok: false, problem: { field: "name", code: "name_required", message: expect.any(String) } });
  });

  it("rejects an invalid email", () => {
    const result = checkComment({ ...good, email: "not-an-email" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem.code).toBe("email_invalid");
  });

  it("rejects an empty body", () => {
    const result = checkComment({ ...good, body: " " });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem.code).toBe("body_required");
  });

  it("rejects a body that is nothing but a tag", () => {
    const result = checkComment({ ...good, body: "<script>x</script>" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem.code).toBe("body_required");
  });

  it("rejects a link in the body", () => {
    const result = checkComment({ ...good, body: "Great post, see https://spam.example" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem).toMatchObject({ field: "body", code: "link_not_allowed" });
  });

  it("rejects a bare domain in the body", () => {
    const result = checkComment({ ...good, body: "we are cheap-pills.com" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem.code).toBe("link_not_allowed");
  });

  it("truncates a very long body", () => {
    const result = checkComment({ ...good, body: "x".repeat(BODY_MAX + 500) });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.body.length).toBe(BODY_MAX);
  });
});
