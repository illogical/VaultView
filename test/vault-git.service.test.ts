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

  it("reports git as usable in the fixture vault", async () => {
    expect(await isGitUsable(vaultRoot)).toBe(true);
  });

  it("returns no entries when the working tree is clean", async () => {
    expect(await getGitStatus(vaultRoot)).toEqual([]);
  });

  it("reports a modified file after an edit", async () => {
    const target = "00-Inbox/2026-01-01_sample-draft.md";
    writeFileSync(join(vaultRoot, target), "changed content\n", "utf8");

    const entries = await getGitStatus(vaultRoot);
    expect(entries).toContainEqual({ path: target, status: "modified" });
  });

  it("overlapping whole-vault status calls share one git run, later calls run again", async () => {
    const [a, b] = await Promise.all([getGitStatus(vaultRoot), getGitStatus(vaultRoot)]);
    expect(a).toBe(b); // the same parsed array: one git process

    writeFileSync(join(vaultRoot, "00-Inbox", "after.md"), "hi\n", "utf8");
    const c = await getGitStatus(vaultRoot);
    expect(c).not.toBe(a);
    expect(c).toContainEqual({ path: "00-Inbox/after.md", status: "untracked" });
  });

  it("reports an untracked file", async () => {
    writeFileSync(join(vaultRoot, "00-Inbox", "new-file.md"), "hi\n", "utf8");

    const entries = await getGitStatus(vaultRoot, "00-Inbox/new-file.md");
    expect(entries).toContainEqual({ path: "00-Inbox/new-file.md", status: "untracked" });
  });

  it("diffs a modified file against HEAD", async () => {
    const target = "00-Inbox/2026-01-01_sample-draft.md";
    writeFileSync(join(vaultRoot, target), "changed content\n", "utf8");

    const result = await getGitDiff(vaultRoot, target);
    expect(result.ref).toBe("HEAD");
    expect(result.diff).toContain("changed content");
  });
});
