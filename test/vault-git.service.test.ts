import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestVault, destroyTestVault } from "./setup/create-test-vault.js";
import { getGitDiff, getGitStatus, isGitUsable } from "../src/services/vault-git.service.js";

describe("vault-git.service", () => {
  let vaultRoot: string;

  beforeEach(() => {
    vaultRoot = createTestVault();
  });

  afterEach(() => {
    destroyTestVault(vaultRoot);
  });

  it("reports git as usable in the fixture vault", () => {
    expect(isGitUsable(vaultRoot)).toBe(true);
  });

  it("returns no entries when the working tree is clean", () => {
    expect(getGitStatus(vaultRoot)).toEqual([]);
  });

  it("reports a modified file after an edit", () => {
    const target = "00-Inbox/2026-01-01_sample-draft.md";
    writeFileSync(join(vaultRoot, target), "changed content\n", "utf8");

    const entries = getGitStatus(vaultRoot);
    expect(entries).toContainEqual({ path: target, status: "modified" });
  });

  it("reports an untracked file", () => {
    writeFileSync(join(vaultRoot, "00-Inbox", "new-file.md"), "hi\n", "utf8");

    const entries = getGitStatus(vaultRoot, "00-Inbox/new-file.md");
    expect(entries).toContainEqual({ path: "00-Inbox/new-file.md", status: "untracked" });
  });

  it("diffs a modified file against HEAD", () => {
    const target = "00-Inbox/2026-01-01_sample-draft.md";
    writeFileSync(join(vaultRoot, target), "changed content\n", "utf8");

    const result = getGitDiff(vaultRoot, target);
    expect(result.ref).toBe("HEAD");
    expect(result.diff).toContain("changed content");
  });
});
