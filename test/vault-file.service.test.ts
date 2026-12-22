import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestVault, destroyTestVault } from "./setup/create-test-vault.js";
import {
  FileExistsError,
  FileNotFoundError,
  FrontmatterParseError,
  MetadataValidationError,
  PathTraversalError,
  ReservedFileError,
  createVaultFile,
  listTree,
  readVaultFile,
  replaceVaultFile,
} from "../src/services/vault-file.service.js";

describe("vault-file.service", () => {
  let vaultRoot: string;

  beforeEach(() => {
    vaultRoot = createTestVault();
  });

  afterEach(() => {
    destroyTestVault(vaultRoot);
  });

  it("lists the folder/file tree", () => {
    const tree = listTree(vaultRoot);
    const names = tree.map((n) => n.name);
    expect(names).toContain("00-Inbox");
    expect(names).toContain("20-Knowledge");
    expect(names).toContain("index.md");
  });

  it("lists dot-entries by default and skips them with includeHidden: false", () => {
    mkdirSync(join(vaultRoot, ".agents"), { recursive: true });
    writeFileSync(join(vaultRoot, ".agents", "SKILL.md"), "x\n", "utf8");
    expect(listTree(vaultRoot).map((n) => n.name)).toContain(".agents");
    const visible = listTree(vaultRoot, undefined, { includeHidden: false }).map((n) => n.name);
    expect(visible).not.toContain(".agents");
    expect(visible).toContain("00-Inbox");
  });

  it("reads a file's frontmatter and body", () => {
    const record = readVaultFile(vaultRoot, "00-Inbox/2026-01-01_sample-draft.md");
    expect(record.frontmatter["type"]).toBe("note");
    expect(record.frontmatter["tags"]).toEqual(["Draft", "Notes"]);
    expect(record.body).toContain("sample draft body");
  });

  it("404s on read of a missing file", () => {
    expect(() => readVaultFile(vaultRoot, "00-Inbox/does-not-exist.md")).toThrow(FileNotFoundError);
  });

  it("rejects path traversal on read", () => {
    expect(() => readVaultFile(vaultRoot, "../../etc/passwd")).toThrow(PathTraversalError);
  });

  describe("createVaultFile", () => {
    it("creates a file with derived filename, folder, and dates", () => {
      const record = createVaultFile(vaultRoot, {
        type: "note",
        title: "My New Concept",
        description: "A test concept.",
        tags: ["Draft", "Notes"],
        body: "Hello world.",
        status: "draft",
        owner: "Matt / Agent",
      });
      expect(record.path).toMatch(/^00-Inbox\/\d{4}-\d{2}-\d{2}_my-new-concept\.md$/);
      expect(record.frontmatter["created"]).toBe(record.frontmatter["updated"]);
      expect(record.frontmatter["sources"]).toBeUndefined();
    });

    it("honors pathOverride", () => {
      const record = createVaultFile(vaultRoot, {
        type: "workflow",
        title: "Promoted Doc",
        description: "A promoted doc.",
        tags: ["Workflow", "Software"],
        body: "Body.",
        status: "stable",
        owner: "Matt / Agent",
        pathOverride: "10-Projects/demo/promoted-doc.md",
      });
      expect(record.path).toBe("10-Projects/demo/promoted-doc.md");
    });

    it("rejects an invalid tag before write ever happens (zod boundary)", () => {
      // Service-level tags are already ControlledTag-typed by the caller's
      // TS types; the runtime guard is exercised via the route/schema layer.
      // Here we assert the double-check in the service also catches a bad
      // status value smuggled past the type system.
      expect(() =>
        createVaultFile(vaultRoot, {
          type: "note",
          title: "Bad Status",
          description: "d",
          tags: ["Draft", "Notes"],
          body: "b",
          // @ts-expect-error intentionally invalid to exercise the runtime guard
          status: "not-a-status",
          owner: "Matt / Agent",
        }),
      ).toThrow(MetadataValidationError);
    });

    it("rejects creating over an existing path", () => {
      expect(() =>
        createVaultFile(vaultRoot, {
          type: "note",
          title: "Sample Draft",
          description: "dup",
          tags: ["Draft"],
          body: "b",
          status: "draft",
          owner: "Matt / Agent",
          pathOverride: "00-Inbox/2026-01-01_sample-draft.md",
        }),
      ).toThrow(FileExistsError);
    });

    it("refuses to target a reserved file", () => {
      expect(() =>
        createVaultFile(vaultRoot, {
          type: "note",
          title: "index",
          description: "d",
          tags: ["Draft"],
          body: "b",
          status: "draft",
          owner: "Matt / Agent",
          pathOverride: "index.md",
        }),
      ).toThrow(ReservedFileError);
    });

    it("rejects a pathOverride that escapes the vault root", () => {
      expect(() =>
        createVaultFile(vaultRoot, {
          type: "note",
          title: "escape",
          description: "d",
          tags: ["Draft"],
          body: "b",
          status: "draft",
          owner: "Matt / Agent",
          pathOverride: "../outside.md",
        }),
      ).toThrow(PathTraversalError);
    });
  });

  describe("replaceVaultFile", () => {
    it("404s when the target doesn't exist", () => {
      expect(() =>
        replaceVaultFile(vaultRoot, { path: "00-Inbox/nope.md", content: "---\ntype: note\n---\nbody" }),
      ).toThrow(FileNotFoundError);
    });

    it("preserves created and overwrites updated", () => {
      const content = [
        "---",
        "type: note",
        "title: Sample draft",
        "description: updated desc",
        "tags:",
        "  - Draft",
        "  - Notes",
        "created: 2020-01-01",
        "updated: 2020-01-01",
        "status: draft",
        "owner: Matt / Agent",
        "---",
        "",
        "New body.",
      ].join("\n");

      const record = replaceVaultFile(vaultRoot, { path: "00-Inbox/2026-01-01_sample-draft.md", content });
      expect(record.frontmatter["created"]).toBe("2020-01-01");
      expect(record.frontmatter["updated"]).not.toBe("2020-01-01");
      expect(record.body).toContain("New body.");
    });

    it("422s on unparseable/missing type frontmatter", () => {
      expect(() =>
        replaceVaultFile(vaultRoot, { path: "00-Inbox/2026-01-01_sample-draft.md", content: "no frontmatter here" }),
      ).toThrow(FrontmatterParseError);
    });

    it("refuses to replace a reserved file", () => {
      expect(() => replaceVaultFile(vaultRoot, { path: "index.md", content: "---\ntype: x\n---\nbody" })).toThrow(
        ReservedFileError,
      );
    });
  });
});
