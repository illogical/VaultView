import { existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigService, config } from "../src/config/config.service.js";
import {
  FileNotFoundError,
  InvalidPathError,
  PathTraversalError,
  ReservedFileError,
} from "../src/services/vault-file.service.js";
import {
  DEFAULT_GIT_AUTHOR_EMAIL,
  DEFAULT_GIT_AUTHOR_NAME,
  GitLockError,
  GitStateError,
  commitFile,
  discardFile,
  getFileGitState,
  getGitDiff,
  getGitStatus,
  stageFile,
  unstageFile,
} from "../src/services/vault-git.service.js";
import { withVaultWriteLock } from "../src/services/vault-lock.js";
import {
  TEST_GIT_EMAIL,
  TEST_GIT_NAME,
  createTestVault,
  destroyTestVault,
  gitOut,
  isolateGlobalGitConfig,
} from "./setup/create-test-vault.js";

const SAMPLE = "00-Inbox/2026-01-01_sample-draft.md";
const WORKFLOW = "20-Knowledge/workflows/2026-01-01_sample-workflow.md";

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error("expected the operation to reject");
}

async function expectStateError(promise: Promise<unknown>, code: string, state: string) {
  const err = await caught(promise);
  expect(err).toBeInstanceOf(GitStateError);
  expect(err).toMatchObject({ code, state });
}

function makeHelpers(getRoot: () => string) {
  const abs = (rel: string) => join(getRoot(), rel);
  return {
    abs,
    write(rel: string, content: string) {
      mkdirSync(dirname(abs(rel)), { recursive: true });
      writeFileSync(abs(rel), content, "utf8");
    },
    read: (rel: string) => readFileSync(abs(rel), "utf8"),
    state: (rel: string) => getFileGitState(getRoot(), rel),
    head: () => gitOut(getRoot(), ["rev-parse", "HEAD"]).trim(),
    headContent: (rel: string) => gitOut(getRoot(), ["show", `HEAD:${rel}`]),
    indexContent: (rel: string) => gitOut(getRoot(), ["show", `:${rel}`]),
    commitCount: () => Number(gitOut(getRoot(), ["rev-list", "--count", "HEAD"]).trim()),
    inHead: (rel: string) => gitOut(getRoot(), ["ls-tree", "-r", "-z", "--name-only", "HEAD"]).split("\0").includes(rel),
  };
}

describe("git write operations", () => {
  let vaultRoot: string;
  const h = makeHelpers(() => vaultRoot);

  beforeEach(() => {
    vaultRoot = createTestVault();
  });
  afterEach(() => {
    destroyTestVault(vaultRoot);
  });

  describe("state transitions", () => {
    it("untracked → staged-new → committed (clean)", async () => {
      const rel = "00-Inbox/2026-02-01_new-note.md";
      h.write(rel, "# New\n");
      expect(await h.state(rel)).toBe("untracked");

      expect(await stageFile(vaultRoot, rel)).toEqual({ path: rel, state: "staged-new" });
      expect(await getGitStatus(vaultRoot)).toEqual([{ path: rel, status: "staged-new" }]);

      const before = h.head();
      const result = await commitFile(vaultRoot, rel, "Add new note");
      expect(result).toMatchObject({ path: rel, state: "clean", message: "Add new note" });
      expect(result.commit).toBe(h.head());
      expect(gitOut(vaultRoot, ["rev-parse", "HEAD~1"]).trim()).toBe(before);
      expect(gitOut(vaultRoot, ["log", "-1", "--format=%s"]).trim()).toBe("Add new note");
      expect(h.headContent(rel)).toBe("# New\n");
      expect(await getGitStatus(vaultRoot)).toEqual([]);
    });

    it("clean → modified → staged → committed (clean)", async () => {
      expect(await h.state(SAMPLE)).toBe("clean");
      h.write(SAMPLE, "rewritten body\n");
      expect(await h.state(SAMPLE)).toBe("modified");

      expect(await stageFile(vaultRoot, SAMPLE)).toEqual({ path: SAMPLE, state: "staged" });
      expect(h.indexContent(SAMPLE)).toBe("rewritten body\n");

      const result = await commitFile(vaultRoot, SAMPLE, "Rewrite sample");
      expect(result.state).toBe("clean");
      expect(h.headContent(SAMPLE)).toBe("rewritten body\n");
      expect(await getGitStatus(vaultRoot)).toEqual([]);
    });

    it("modified-staged: staged then edited again blocks commit until re-staged", async () => {
      h.write(SAMPLE, "v1\n");
      await stageFile(vaultRoot, SAMPLE);
      h.write(SAMPLE, "v2\n");
      expect(await h.state(SAMPLE)).toBe("modified-staged");

      const head = h.head();
      await expectStateError(commitFile(vaultRoot, SAMPLE, "too early"), "UNSTAGED_CHANGES", "modified-staged");
      expect(h.head()).toBe(head);

      // The staged diff (HEAD→index) holds v1; the working diff (HEAD→worktree) holds v2.
      const staged = await getGitDiff(vaultRoot, SAMPLE, undefined, "staged");
      expect(staged.mode).toBe("staged");
      expect(staged.diff).toContain("+v1");
      expect(staged.diff).not.toContain("+v2");
      const working = await getGitDiff(vaultRoot, SAMPLE, undefined, "working");
      expect(working.diff).toContain("+v2");
      expect(working.diff).not.toContain("+v1");

      expect((await stageFile(vaultRoot, SAMPLE)).state).toBe("staged");
      await commitFile(vaultRoot, SAMPLE, "v2");
      expect(h.headContent(SAMPLE)).toBe("v2\n");
    });

    it("modified-staged from staged-new: discard returns to staged-new with the staged content", async () => {
      const rel = "00-Inbox/fresh.md";
      h.write(rel, "first\n");
      expect((await stageFile(vaultRoot, rel)).state).toBe("staged-new");
      h.write(rel, "second\n");
      expect(await h.state(rel)).toBe("modified-staged");

      expect(await discardFile(vaultRoot, rel)).toEqual({ path: rel, state: "staged-new" });
      expect(h.read(rel)).toBe("first\n");
      expect((await commitFile(vaultRoot, rel, "add fresh")).state).toBe("clean");
      expect(h.headContent(rel)).toBe("first\n");
    });

    it("stages and commits a deletion of a tracked file", async () => {
      unlinkSync(h.abs(SAMPLE));
      expect(await h.state(SAMPLE)).toBe("modified");
      expect((await stageFile(vaultRoot, SAMPLE)).state).toBe("staged");
      expect((await commitFile(vaultRoot, SAMPLE, "remove sample")).state).toBe("clean");
      expect(h.inHead(SAMPLE)).toBe(false);
    });

    it("stage is idempotent on staged and clean files", async () => {
      expect(await stageFile(vaultRoot, SAMPLE)).toEqual({ path: SAMPLE, state: "clean" });
      h.write(SAMPLE, "x\n");
      await stageFile(vaultRoot, SAMPLE);
      expect(await stageFile(vaultRoot, SAMPLE)).toEqual({ path: SAMPLE, state: "staged" });
    });
  });

  describe("unstage", () => {
    it("staged → modified, keeping the working-tree edit", async () => {
      h.write(SAMPLE, "edit\n");
      await stageFile(vaultRoot, SAMPLE);
      expect(await unstageFile(vaultRoot, SAMPLE)).toEqual({ path: SAMPLE, state: "modified" });
      expect(h.read(SAMPLE)).toBe("edit\n");
      expect(h.indexContent(SAMPLE)).toBe(h.headContent(SAMPLE));
    });

    it("staged-new → untracked, keeping the file", async () => {
      const rel = "00-Inbox/unstage-me.md";
      h.write(rel, "keep me\n");
      await stageFile(vaultRoot, rel);
      expect(await unstageFile(vaultRoot, rel)).toEqual({ path: rel, state: "untracked" });
      expect(h.read(rel)).toBe("keep me\n");
    });

    it("modified-staged → modified, keeping the latest working-tree content", async () => {
      h.write(SAMPLE, "v1\n");
      await stageFile(vaultRoot, SAMPLE);
      h.write(SAMPLE, "v2\n");
      expect(await unstageFile(vaultRoot, SAMPLE)).toEqual({ path: SAMPLE, state: "modified" });
      expect(h.read(SAMPLE)).toBe("v2\n");
    });

    it("is a no-op on clean, modified and untracked files", async () => {
      expect((await unstageFile(vaultRoot, SAMPLE)).state).toBe("clean");
      h.write(WORKFLOW, "changed\n");
      expect((await unstageFile(vaultRoot, WORKFLOW)).state).toBe("modified");
      h.write("00-Inbox/u.md", "u\n");
      expect((await unstageFile(vaultRoot, "00-Inbox/u.md")).state).toBe("untracked");
    });

    it("works in a repo with no commits yet (HEAD unresolvable)", async () => {
      const empty = join(vaultRoot, "..", `${vaultRoot.split(/[\\/]/).pop()}-empty`);
      mkdirSync(empty);
      try {
        gitOut(empty, ["init", "-q"]);
        writeFileSync(join(empty, "a.md"), "a\n", "utf8");
        expect((await stageFile(empty, "a.md")).state).toBe("staged-new");
        expect(await unstageFile(empty, "a.md")).toEqual({ path: "a.md", state: "untracked" });
      } finally {
        rmSync(empty, { recursive: true, force: true });
      }
    });
  });

  describe("discard", () => {
    it("modified → clean, restoring the committed content", async () => {
      const original = h.read(SAMPLE);
      h.write(SAMPLE, "scratch\n");
      expect(await discardFile(vaultRoot, SAMPLE)).toEqual({ path: SAMPLE, state: "clean" });
      expect(h.read(SAMPLE)).toBe(original);
    });

    it("modified-staged → staged, restoring the staged content", async () => {
      h.write(SAMPLE, "v1\n");
      await stageFile(vaultRoot, SAMPLE);
      h.write(SAMPLE, "v2\n");
      expect(await discardFile(vaultRoot, SAMPLE)).toEqual({ path: SAMPLE, state: "staged" });
      expect(h.read(SAMPLE)).toBe("v1\n");
    });

    it("restores a tracked file deleted from the working tree", async () => {
      const original = h.read(SAMPLE);
      unlinkSync(h.abs(SAMPLE));
      expect((await discardFile(vaultRoot, SAMPLE)).state).toBe("clean");
      expect(h.read(SAMPLE)).toBe(original);
    });

    it("refuses an untracked file and leaves it on disk untouched", async () => {
      const rel = "00-Inbox/only-copy.md";
      h.write(rel, "irreplaceable\n");
      await expectStateError(discardFile(vaultRoot, rel), "UNTRACKED", "untracked");
      expect(h.read(rel)).toBe("irreplaceable\n");
      expect(await h.state(rel)).toBe("untracked");
    });

    it("refuses when there are no unstaged changes (clean, staged, staged-new)", async () => {
      await expectStateError(discardFile(vaultRoot, SAMPLE), "NOTHING_TO_DISCARD", "clean");
      h.write(SAMPLE, "staged edit\n");
      await stageFile(vaultRoot, SAMPLE);
      await expectStateError(discardFile(vaultRoot, SAMPLE), "NOTHING_TO_DISCARD", "staged");
      expect(h.read(SAMPLE)).toBe("staged edit\n");
      h.write("00-Inbox/n.md", "n\n");
      await stageFile(vaultRoot, "00-Inbox/n.md");
      await expectStateError(discardFile(vaultRoot, "00-Inbox/n.md"), "NOTHING_TO_DISCARD", "staged-new");
    });
  });

  describe("commit refusals", () => {
    it.each([
      ["clean", () => {}],
      ["modified", (w: (r: string, c: string) => void) => w(SAMPLE, "unstaged\n")],
    ] as const)("refuses with NOTHING_STAGED when the file is %s", async (state, prep) => {
      prep(h.write);
      const head = h.head();
      await expectStateError(commitFile(vaultRoot, SAMPLE, "msg"), "NOTHING_STAGED", state);
      expect(h.head()).toBe(head);
    });

    it("refuses with NOTHING_STAGED for an untracked file", async () => {
      h.write("00-Inbox/new.md", "new\n");
      const head = h.head();
      await expectStateError(commitFile(vaultRoot, "00-Inbox/new.md", "msg"), "NOTHING_STAGED", "untracked");
      expect(h.head()).toBe(head);
    });

    it("commits only the named file and leaves other staged files staged", async () => {
      h.write(SAMPLE, "sample change\n");
      h.write(WORKFLOW, "workflow change\n");
      await stageFile(vaultRoot, SAMPLE);
      await stageFile(vaultRoot, WORKFLOW);

      await commitFile(vaultRoot, SAMPLE, "only sample");
      expect(h.headContent(SAMPLE)).toBe("sample change\n");
      expect(h.headContent(WORKFLOW)).not.toBe("workflow change\n");
      expect(await h.state(WORKFLOW)).toBe("staged");
      expect(gitOut(vaultRoot, ["show", "--name-only", "--format=", "HEAD"]).trim()).toBe(SAMPLE);
    });

    it("trims the message and keeps a multi-line body", async () => {
      h.write(SAMPLE, "x\n");
      await stageFile(vaultRoot, SAMPLE);
      const result = await commitFile(vaultRoot, SAMPLE, "  Subject line\n\nBody paragraph.  \n");
      expect(result.message).toBe("Subject line\n\nBody paragraph.");
      expect(gitOut(vaultRoot, ["log", "-1", "--format=%B"]).trim()).toBe("Subject line\n\nBody paragraph.");
    });
  });

  describe("missing and invalid targets", () => {
    it.each(["stage", "unstage", "discard", "commit"] as const)("%s on a nonexistent path → FileNotFoundError", async (op) => {
      const rel = "00-Inbox/does-not-exist.md";
      const run = {
        stage: () => stageFile(vaultRoot, rel),
        unstage: () => unstageFile(vaultRoot, rel),
        discard: () => discardFile(vaultRoot, rel),
        commit: () => commitFile(vaultRoot, rel, "m"),
      }[op];
      expect(await caught(run())).toBeInstanceOf(FileNotFoundError);
    });

    it("rejects a folder and the vault root as targets", async () => {
      expect(await caught(stageFile(vaultRoot, "00-Inbox"))).toBeInstanceOf(InvalidPathError);
      expect(await caught(stageFile(vaultRoot, "."))).toBeInstanceOf(InvalidPathError);
      expect(await caught(commitFile(vaultRoot, "00-Inbox/", "m"))).toBeInstanceOf(InvalidPathError);
    });

    it("treats glob and pathspec-magic input literally instead of widening the operation", async () => {
      h.write("00-Inbox/a.md", "a\n");
      h.write("00-Inbox/b.md", "b\n");
      for (const pattern of ["00-Inbox/*.md", "*", ":(glob)**/*.md", ":/"]) {
        const err = await caught(stageFile(vaultRoot, pattern));
        expect(err instanceof FileNotFoundError || err instanceof InvalidPathError).toBe(true);
      }
      expect(await h.state("00-Inbox/a.md")).toBe("untracked");
      expect(await h.state("00-Inbox/b.md")).toBe("untracked");
    });

    it("normalizes redundant segments and returns the canonical path", async () => {
      h.write(SAMPLE, "x\n");
      expect(await stageFile(vaultRoot, `./00-Inbox/../${SAMPLE}`)).toEqual({ path: SAMPLE, state: "staged" });
    });
  });

  describe("path traversal and git internals on every git operation", () => {
    const outside = () => join(tmpdir(), "vaultview-outside-target.md");
    const badPaths = () => [
      "../outside.md",
      "00-Inbox/../../outside.md",
      "../../../../../../etc/passwd",
      outside(),
      ".git/config",
      ".GIT/HEAD",
      "00-Inbox/../.git/index",
      ".git",
    ];
    const ops = {
      stage: (p: string) => stageFile(vaultRoot, p),
      unstage: (p: string) => unstageFile(vaultRoot, p),
      discard: (p: string) => discardFile(vaultRoot, p),
      commit: (p: string) => commitFile(vaultRoot, p, "msg"),
      status: (p: string) => getGitStatus(vaultRoot, p),
      diff: (p: string) => getGitDiff(vaultRoot, p),
      stagedDiff: (p: string) => getGitDiff(vaultRoot, p, undefined, "staged"),
    };

    it.each(Object.keys(ops))("%s rejects every escaping or .git path", async (op) => {
      writeFileSync(outside(), "outside\n", "utf8");
      try {
        const head = h.head();
        for (const bad of badPaths()) {
          const err = await caught(ops[op as keyof typeof ops](bad));
          expect(err instanceof PathTraversalError || err instanceof InvalidPathError, `${op} ${bad}`).toBe(true);
        }
        expect(h.head()).toBe(head);
        expect(await getGitStatus(vaultRoot)).toEqual([]);
        expect(readFileSync(outside(), "utf8")).toBe("outside\n");
      } finally {
        rmSync(outside(), { force: true });
      }
    });
  });

  describe("paths with spaces, non-ASCII names and nested folders", () => {
    it.each([
      "00-Inbox/my note with spaces.md",
      "00-Inbox/café — résumé.md",
      "10-Projects/alpha/deep/er/2026-02-01_plan.md",
      "10-Projects/my project/sub folder/notes file.md",
    ])("full cycle for %s", async (rel) => {
      h.write(rel, "content\n");
      // -uall: a file inside a brand-new folder is listed itself, not collapsed to "folder/".
      expect(await getGitStatus(vaultRoot)).toEqual([{ path: rel, status: "untracked" }]);
      expect(await getGitStatus(vaultRoot, rel)).toEqual([{ path: rel, status: "untracked" }]);

      expect((await stageFile(vaultRoot, rel)).state).toBe("staged-new");
      expect((await commitFile(vaultRoot, rel, `add ${rel}`)).state).toBe("clean");
      expect(h.inHead(rel)).toBe(true);

      h.write(rel, "changed\n");
      expect(await getGitStatus(vaultRoot)).toEqual([{ path: rel, status: "modified" }]);
      expect((await getGitDiff(vaultRoot, rel)).diff).toContain("+changed");
      expect((await discardFile(vaultRoot, rel)).state).toBe("clean");
      expect(h.read(rel)).toBe("content\n");
    });
  });

  describe("reserved files", () => {
    it("stage and commit are allowed on index.md (they don't rewrite content)", async () => {
      h.write("index.md", "updated index\n");
      expect((await stageFile(vaultRoot, "index.md")).state).toBe("staged");
      expect((await commitFile(vaultRoot, "index.md", "index update")).state).toBe("clean");
      expect(h.headContent("index.md")).toBe("updated index\n");
    });

    it.each(["index.md", "00-Inbox/log.md", "20-Knowledge/index.md"])("discard refuses %s and leaves it unchanged", async (rel) => {
      h.write(rel, "base\n");
      await stageFile(vaultRoot, rel);
      await commitFile(vaultRoot, rel, "base");
      h.write(rel, "edited by another process\n");
      expect(await caught(discardFile(vaultRoot, rel))).toBeInstanceOf(ReservedFileError);
      expect(h.read(rel)).toBe("edited by another process\n");
    });
  });
});

describe("CRLF working tree with core.autocrlf=true (the container's setting)", () => {
  let vaultRoot: string;
  const h = makeHelpers(() => vaultRoot);

  beforeEach(() => {
    vaultRoot = createTestVault({ autocrlf: true, crlf: true });
  });
  afterEach(() => {
    destroyTestVault(vaultRoot);
  });

  it("the fixture really is CRLF on disk and LF in the index", () => {
    expect(h.read(SAMPLE)).toContain("\r\n");
    expect(h.indexContent(SAMPLE)).not.toContain("\r");
  });

  it("reports a clean tree, not false 'modified'", async () => {
    expect(await getGitStatus(vaultRoot)).toEqual([]);
  });

  it("stays clean after the same bytes are rewritten with a new mtime", async () => {
    const bytes = h.read(SAMPLE);
    h.write(SAMPLE, bytes);
    const future = new Date(Date.now() + 60_000);
    utimesSync(h.abs(SAMPLE), future, future);
    expect(await getGitStatus(vaultRoot)).toEqual([]);
  });

  // Pins real git behavior that motivates the raw save's line-ending rule
  // (plan §A9): an LF rewrite of a CRLF checkout is a phantom "modified"
  // with an empty diff, and it persists until the file is re-added. A
  // browser <textarea> always hands back LF, so the raw save must keep the
  // file's CRLF style (tested in vault-raw-save.test.ts).
  it("pins git's phantom 'modified' for an LF rewrite of a CRLF file, cleared by staging", async () => {
    h.write(SAMPLE, h.read(SAMPLE).replace(/\r\n/g, "\n"));
    expect(await h.state(SAMPLE)).toBe("modified");
    expect((await getGitDiff(vaultRoot, SAMPLE)).diff).toBe("");
    expect((await stageFile(vaultRoot, SAMPLE)).state).toBe("clean");
  });

  it("a real CRLF edit is modified → staged → committed, normalized to LF, without ^M in diffs", async () => {
    h.write(SAMPLE, h.read(SAMPLE).replace(/\r\n$/, "\r\nAppended line.\r\n"));
    expect(await h.state(SAMPLE)).toBe("modified");
    const working = await getGitDiff(vaultRoot, SAMPLE);
    expect(working.diff).toContain("+Appended line.");
    expect(working.diff).not.toContain("\r");

    expect((await stageFile(vaultRoot, SAMPLE)).state).toBe("staged");
    expect((await getGitDiff(vaultRoot, SAMPLE, undefined, "staged")).diff).not.toContain("\r");
    expect((await commitFile(vaultRoot, SAMPLE, "append")).state).toBe("clean");
    expect(h.headContent(SAMPLE)).toContain("Appended line.\n");
    expect(h.headContent(SAMPLE)).not.toContain("\r");
    expect(await getGitStatus(vaultRoot)).toEqual([]);
  });

  it("a new CRLF file goes untracked → staged-new → clean", async () => {
    const rel = "00-Inbox/windows note.md";
    h.write(rel, "line one\r\nline two\r\n");
    expect((await stageFile(vaultRoot, rel)).state).toBe("staged-new");
    expect((await commitFile(vaultRoot, rel, "add")).state).toBe("clean");
    expect(h.headContent(rel)).toBe("line one\nline two\n");
    expect(await getGitStatus(vaultRoot)).toEqual([]);
  });

  it("discard restores CRLF content and leaves the tree clean", async () => {
    const original = h.read(SAMPLE);
    h.write(SAMPLE, "scratch\r\n");
    expect((await discardFile(vaultRoot, SAMPLE)).state).toBe("clean");
    expect(h.read(SAMPLE)).toBe(original);
  });
});

describe("commit author identity", () => {
  let vaultRoot: string;
  let restoreGitConfig: () => void;
  const h = makeHelpers(() => vaultRoot);
  const authorOf = () => gitOut(vaultRoot, ["log", "-1", "--format=%an <%ae>|%cn <%ce>"]).trim();

  async function commitSomething() {
    h.write(SAMPLE, `edit ${Math.random()}\n`);
    await stageFile(vaultRoot, SAMPLE);
    await commitFile(vaultRoot, SAMPLE, "identity test");
  }

  beforeEach(() => {
    restoreGitConfig = isolateGlobalGitConfig();
  });
  afterEach(() => {
    config.gitAuthorName = "";
    config.gitAuthorEmail = "";
    destroyTestVault(vaultRoot);
    restoreGitConfig();
  });

  it("uses the defaults for author and committer with no identity anywhere (the container case)", async () => {
    vaultRoot = createTestVault({ identity: false });
    await commitSomething();
    const ident = `${DEFAULT_GIT_AUTHOR_NAME} <${DEFAULT_GIT_AUTHOR_EMAIL}>`;
    expect(authorOf()).toBe(`${ident}|${ident}`);
  });

  it("uses the vault's git config identity when VAULT_GIT_AUTHOR_* are unset (host dev)", async () => {
    vaultRoot = createTestVault();
    await commitSomething();
    const ident = `${TEST_GIT_NAME} <${TEST_GIT_EMAIL}>`;
    expect(authorOf()).toBe(`${ident}|${ident}`);
  });

  it("VAULT_GIT_AUTHOR_* override the vault's git config", async () => {
    vaultRoot = createTestVault();
    config.gitAuthorName = "Ada Agent";
    config.gitAuthorEmail = "ada@example.test";
    await commitSomething();
    expect(authorOf()).toBe("Ada Agent <ada@example.test>|Ada Agent <ada@example.test>");
  });

  it("resolves name and email independently", async () => {
    vaultRoot = createTestVault({ identity: false });
    config.gitAuthorName = "Only Name";
    await commitSomething();
    expect(authorOf()).toBe(`Only Name <${DEFAULT_GIT_AUTHOR_EMAIL}>|Only Name <${DEFAULT_GIT_AUTHOR_EMAIL}>`);
  });

  it("never writes an identity into the vault's git config", async () => {
    vaultRoot = createTestVault({ identity: false });
    config.gitAuthorName = "Ada Agent";
    await commitSomething();
    expect(readFileSync(join(vaultRoot, ".git", "config"), "utf8")).not.toMatch(/\[user\]|Ada Agent|vaultview@localhost/);
  });

  it("ConfigService reads VAULT_GIT_AUTHOR_NAME/EMAIL from the environment", () => {
    vaultRoot = createTestVault();
    const saved = { n: process.env["VAULT_GIT_AUTHOR_NAME"], e: process.env["VAULT_GIT_AUTHOR_EMAIL"] };
    process.env["VAULT_GIT_AUTHOR_NAME"] = " Env Name ";
    process.env["VAULT_GIT_AUTHOR_EMAIL"] = "env@example.test";
    try {
      const svc = new ConfigService().load({ envPath: join(vaultRoot, "no-such.env"), force: true });
      expect(svc.gitAuthorName).toBe("Env Name");
      expect(svc.gitAuthorEmail).toBe("env@example.test");
      expect(new ConfigService().gitAuthorName).toBe("");
    } finally {
      for (const [key, value] of [["VAULT_GIT_AUTHOR_NAME", saved.n], ["VAULT_GIT_AUTHOR_EMAIL", saved.e]] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});

describe("concurrency", () => {
  let vaultRoot: string;
  const h = makeHelpers(() => vaultRoot);
  const lockPath = () => join(vaultRoot, ".git", "index.lock");

  beforeEach(() => {
    vaultRoot = createTestVault();
  });
  afterEach(() => {
    destroyTestVault(vaultRoot);
  });

  describe("withVaultWriteLock", () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    it("runs operations on one vault one at a time, in call order", async () => {
      const events: string[] = [];
      let active = 0;
      let maxActive = 0;
      const task = (id: number, ms: number) =>
        withVaultWriteLock(vaultRoot, async () => {
          active++;
          maxActive = Math.max(maxActive, active);
          events.push(`start ${id}`);
          await sleep(ms);
          events.push(`end ${id}`);
          active--;
          return id;
        });
      expect(await Promise.all([task(1, 30), task(2, 5), task(3, 15)])).toEqual([1, 2, 3]);
      expect(maxActive).toBe(1);
      expect(events).toEqual(["start 1", "end 1", "start 2", "end 2", "start 3", "end 3"]);
    });

    it("releases the lock when an operation throws", async () => {
      const first = withVaultWriteLock(vaultRoot, async () => {
        throw new Error("boom");
      });
      const second = withVaultWriteLock(vaultRoot, async () => "ran");
      await expect(first).rejects.toThrow("boom");
      expect(await second).toBe("ran");
    });

    it("treats path spellings of the same vault as one lock", async () => {
      let active = 0;
      let maxActive = 0;
      const task = (root: string) =>
        withVaultWriteLock(root, async () => {
          active++;
          maxActive = Math.max(maxActive, active);
          await sleep(10);
          active--;
        });
      await Promise.all([task(vaultRoot), task(join(vaultRoot, "00-Inbox", "..")), task(`${vaultRoot}/`)]);
      expect(maxActive).toBe(1);
    });

    it("does not serialize different vaults against each other", async () => {
      const other = createTestVault();
      try {
        let active = 0;
        let maxActive = 0;
        const task = (root: string) =>
          withVaultWriteLock(root, async () => {
            active++;
            maxActive = Math.max(maxActive, active);
            await sleep(30);
            active--;
          });
        await Promise.all([task(vaultRoot), task(other)]);
        expect(maxActive).toBe(2);
      } finally {
        destroyTestVault(other);
      }
    });
  });

  it("12 overlapping stages and then 12 overlapping commits all succeed without index.lock errors", async () => {
    const files = Array.from({ length: 12 }, (_, i) => `00-Inbox/concurrent ${String(i).padStart(2, "0")}.md`);
    files.forEach((f, i) => h.write(f, `file ${i}\n`));

    const staged = await Promise.allSettled(files.map((f) => stageFile(vaultRoot, f)));
    expect(staged.filter((r) => r.status === "rejected")).toEqual([]);
    expect((await getGitStatus(vaultRoot)).map((e) => e.status)).toEqual(files.map(() => "staged-new"));

    const before = h.commitCount();
    const commits = await Promise.allSettled(files.map((f, i) => commitFile(vaultRoot, f, `commit ${i}`)));
    expect(commits.filter((r) => r.status === "rejected")).toEqual([]);
    const shas = commits.map((r) => (r.status === "fulfilled" ? r.value.commit : ""));
    expect(new Set(shas).size).toBe(12);
    expect(h.commitCount()).toBe(before + 12);
    expect(await getGitStatus(vaultRoot)).toEqual([]);
    expect(existsSync(lockPath())).toBe(false);
    gitOut(vaultRoot, ["fsck", "--no-progress"]); // throws if the repo or index is corrupt
  });

  it("mixed overlapping operations each land in their expected state", async () => {
    const A = "00-Inbox/a.md"; // modified → stage
    const B = "00-Inbox/b.md"; // staged → unstage
    const C = "00-Inbox/c.md"; // modified → discard
    const D = "00-Inbox/d.md"; // untracked → stage
    const E = "00-Inbox/e.md"; // staged → commit
    for (const f of [A, B, C, E]) h.write(f, "base\n");
    gitOut(vaultRoot, ["add", "--", A, B, C, E]);
    gitOut(vaultRoot, ["commit", "-q", "-m", "seed"]);
    for (const f of [A, B, C, E]) h.write(f, "changed\n");
    gitOut(vaultRoot, ["add", "--", B, E]);
    h.write(D, "new\n");

    const results = await Promise.all([
      stageFile(vaultRoot, A),
      unstageFile(vaultRoot, B),
      discardFile(vaultRoot, C),
      stageFile(vaultRoot, D),
      commitFile(vaultRoot, E, "commit e"),
      getGitStatus(vaultRoot), // a concurrent read must not fail either
    ]);
    expect(results.slice(0, 5).map((r) => (r as { state: string }).state)).toEqual([
      "staged",
      "modified",
      "clean",
      "staged-new",
      "clean",
    ]);
    expect(h.read(C)).toBe("base\n");
    expect(h.headContent(E)).toBe("changed\n");
    expect(existsSync(lockPath())).toBe(false);
  });

  it("retries while another process briefly holds index.lock, then succeeds", async () => {
    h.write(SAMPLE, "edit\n");
    writeFileSync(lockPath(), "", "utf8");
    setTimeout(() => rmSync(lockPath(), { force: true }), 150);
    expect((await stageFile(vaultRoot, SAMPLE)).state).toBe("staged");
  });

  it("gives up with GitLockError when index.lock persists, changing nothing", async () => {
    h.write(SAMPLE, "edit\n");
    writeFileSync(lockPath(), "", "utf8");
    try {
      expect(await caught(stageFile(vaultRoot, SAMPLE))).toBeInstanceOf(GitLockError);
    } finally {
      rmSync(lockPath(), { force: true });
    }
    expect(await h.state(SAMPLE)).toBe("modified");
  }, 10_000);

  it("status reads still work while index.lock is held (no optional locks)", async () => {
    h.write(SAMPLE, "edit\n");
    writeFileSync(lockPath(), "", "utf8");
    try {
      expect(await getGitStatus(vaultRoot)).toEqual([{ path: SAMPLE, status: "modified" }]);
    } finally {
      rmSync(lockPath(), { force: true });
    }
  });
});
