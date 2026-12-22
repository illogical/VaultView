import { describe, expect, it } from "vitest";
import { isDirty, normalizeNewlines, stripFrontmatter } from "../lib/markdown.js";

describe("stripFrontmatter", () => {
  it("removes a leading YAML block and keeps the body", () => {
    const text = "---\ntype: note\ntags:\n  - Draft\n---\n\n# Title\n\nBody.";
    expect(stripFrontmatter(text)).toBe("\n# Title\n\nBody.");
  });

  it("handles CRLF files", () => {
    expect(stripFrontmatter("---\r\ntype: note\r\n---\r\n# Hi\r\n")).toBe("# Hi\r\n");
  });

  it("leaves text without frontmatter alone", () => {
    expect(stripFrontmatter("# Just a heading\n")).toBe("# Just a heading\n");
  });

  it("does not treat a horizontal rule in the body as frontmatter", () => {
    expect(stripFrontmatter("Intro\n\n---\n\nAfter")).toBe("Intro\n\n---\n\nAfter");
  });
});

describe("isDirty", () => {
  it("is false when there is nothing to compare", () => {
    expect(isDirty(null, "x")).toBe(false);
    expect(isDirty("x", null)).toBe(false);
  });

  it("is false for identical text", () => {
    expect(isDirty("a\nb", "a\nb")).toBe(false);
  });

  it("ignores CRLF vs LF, because a textarea always yields LF", () => {
    expect(isDirty("a\nb\n", "a\r\nb\r\n")).toBe(false);
    expect(normalizeNewlines("a\r\nb")).toBe("a\nb");
  });

  it("is true for a real change", () => {
    expect(isDirty("a\nc", "a\nb")).toBe(true);
  });
});
