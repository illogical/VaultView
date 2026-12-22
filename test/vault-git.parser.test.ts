import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getFileGitState,
  getGitStatus,
  parsePorcelainZ,
  stageFile,
  stateFromPorcelainCode,
} from "../src/services/vault-git.service.js";
import { createTestVault, destroyTestVault } from "./setup/create-test-vault.js";

const SAMPLE = "00-Inbox/2026-01-01_sample-draft.md";

describe("porcelain parsing", () => {
  it.each([
    ["??", "untracked"],
    [" M", "modified"],
    [" D", "modified"],
    ["M ", "staged"],
    ["D ", "staged"],
    ["R ", "staged"],
    ["A ", "staged-new"],
    ["MM", "modified-staged"],
    ["AM", "modified-staged"],
    ["AD", "modified-staged"],
    ["MD", "modified-staged"],
    ["  ", "clean"],
  ] as const)("maps XY %j to %s", (xy, state) => {
    expect(stateFromPorcelainCode(xy)).toBe(state);
  });

  // DevPlanner docs/features/doc-manager/11-git-panel-state-accuracy.md:
  // trimming the porcelain output stripped the leading space of " M file",
  // so the code read as "M " and an unstaged edit was reported as staged.
  it("regression (doc 11): a leading-space worktree code is modified, never staged", () => {
    const output = ` M ${SAMPLE}\0`;
    expect(parsePorcelainZ(output)).toEqual([{ path: SAMPLE, status: "modified" }]);
    // What the buggy trim() would have produced — pinned so the contrast is explicit.
    expect(stateFromPorcelainCode(output.trim().slice(0, 2))).toBe("staged");
  });

  it("regression (doc 11): every leading-space record in multi-entry output stays modified", () => {
    const output = " M a.md\0 M b.md\0 D c.md\0";
    expect(parsePorcelainZ(output).map((e) => e.status)).toEqual(["modified", "modified", "modified"]);
  });

  it("keeps paths with spaces, quotes and non-ASCII verbatim (-z output is never quoted)", () => {
    const output = '?? 00-Inbox/my note.md\0 M 00-Inbox/café "quoted".md\0';
    expect(parsePorcelainZ(output)).toEqual([
      { path: "00-Inbox/my note.md", status: "untracked" },
      { path: '00-Inbox/café "quoted".md', status: "modified" },
    ]);
  });

  it("does not strip a path's leading or trailing spaces", () => {
    expect(parsePorcelainZ("??  lead.md \0")).toEqual([{ path: " lead.md ", status: "untracked" }]);
  });

  it("consumes the source-path record of a rename and reports the new path", () => {
    const output = "R  new name.md\0old name.md\0 M other.md\0";
    expect(parsePorcelainZ(output)).toEqual([
      { path: "new name.md", status: "staged" },
      { path: "other.md", status: "modified" },
    ]);
  });

  it("returns no entries for empty output", () => {
    expect(parsePorcelainZ("")).toEqual([]);
  });
});

describe("status against a real repo (parser regressions end to end)", () => {
  let vaultRoot: string;
  beforeEach(() => {
    vaultRoot = createTestVault();
  });
  afterEach(() => {
    destroyTestVault(vaultRoot);
  });

  it("regression (doc 11): a single modified file scoped by path reports modified", async () => {
    writeFileSync(join(vaultRoot, SAMPLE), "edited\n", "utf8");
    expect(await getGitStatus(vaultRoot, SAMPLE)).toEqual([{ path: SAMPLE, status: "modified" }]);
    expect(await getFileGitState(vaultRoot, SAMPLE)).toBe("modified");
  });
});

describe("git calls are non-blocking", () => {
  let vaultRoot: string;
  beforeEach(() => {
    vaultRoot = createTestVault();
  });
  afterEach(() => {
    destroyTestVault(vaultRoot);
  });

  // With spawnSync the git call finishes before the promise is even
  // returned, so a setImmediate queued beforehand can't run until after the
  // await resolves. With async spawn it runs while git is in flight.
  it("lets the event loop run while git status is in flight", async () => {
    let ticked = false;
    setImmediate(() => {
      ticked = true;
    });
    await getGitStatus(vaultRoot);
    expect(ticked).toBe(true);
  });

  it("lets the event loop run while a git write is in flight", async () => {
    writeFileSync(join(vaultRoot, SAMPLE), "edited\n", "utf8");
    let ticked = false;
    setImmediate(() => {
      ticked = true;
    });
    await stageFile(vaultRoot, SAMPLE);
    expect(ticked).toBe(true);
  });

  it("src/ never uses synchronous child_process APIs", () => {
    const srcDir = resolve(import.meta.dirname, "..", "src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const abs = join(dir, entry);
        if (statSync(abs).isDirectory()) walk(abs);
        else if (/\.(ts|js)$/.test(entry) && /\b(spawnSync|execSync|execFileSync)\b/.test(readFileSync(abs, "utf8"))) {
          offenders.push(abs);
        }
      }
    };
    walk(srcDir);
    expect(offenders).toEqual([]);
  });
});
