import { describe, expect, it } from "vitest";
import { fileIconFor, fileTypeLabel } from "../lib/file-icons.js";

describe("fileIconFor", () => {
  it.each([
    ["note.md", "markdown", "#519aba"],
    ["util.ts", "ts", "#519aba"],
    ["util.test.ts", "ts", "#e37933"],
    ["util.spec.ts", "ts", "#e37933"],
    ["App.tsx", "react", "#61dafb"],
    ["package.json", "json", "#cbcb41"],
    ["change.diff", "lines", "#6d8086"],
    ["notes.txt", "lines", "#6d8086"],
    [".gitignore", "git", "#6d8086"],
    ["Dockerfile", "lines", "#6d8086"],
  ])("%s → %s", (name, kind, color) => {
    expect(fileIconFor(name)).toMatchObject({ kind, color });
  });

  it("labels the type for the preview", () => {
    expect(fileTypeLabel("a.md")).toBe("Markdown");
    expect(fileTypeLabel("a.test.ts")).toBe("TypeScript test");
    expect(fileTypeLabel("a.yaml")).toBe("YAML");
  });
});
