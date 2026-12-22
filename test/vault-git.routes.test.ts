import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.service.js";
import { createTestVault, destroyTestVault, gitOut } from "./setup/create-test-vault.js";

const SAMPLE = "00-Inbox/2026-01-01_sample-draft.md";

describe("git REST routes", () => {
  let vaultRoot: string;
  let app: ReturnType<typeof createApp>;
  const write = (rel: string, content: string) => {
    mkdirSync(dirname(join(vaultRoot, rel)), { recursive: true });
    writeFileSync(join(vaultRoot, rel), content, "utf8");
  };
  const head = () => gitOut(vaultRoot, ["rev-parse", "HEAD"]).trim();
  const post = (op: string, body: object) => request(app).post(`/api/vault/git/${op}`).send(body);

  beforeEach(() => {
    vaultRoot = createTestVault();
    config.vaultRoot = vaultRoot;
    app = createApp();
  });
  afterEach(() => {
    destroyTestVault(vaultRoot);
  });

  it("walks untracked → staged-new → committed over HTTP", async () => {
    const rel = "00-Inbox/route note.md";
    write(rel, "hello\n");

    let res = await request(app).get("/api/vault/git/status").query({ path: rel });
    expect(res.body).toEqual([{ path: rel, status: "untracked" }]);

    res = await post("stage", { path: rel });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ path: rel, state: "staged-new" });

    res = await request(app).get("/api/vault/file").query({ path: rel });
    expect(res.body.gitStatus).toBe("staged-new");

    res = await post("commit", { path: rel, message: "add route note" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ path: rel, state: "clean", message: "add route note" });
    expect(res.body.commit).toBe(head());
  });

  it("modified → staged → unstage → modified → discard → clean", async () => {
    const original = readFileSync(join(vaultRoot, SAMPLE), "utf8");
    write(SAMPLE, "edited\n");
    expect((await post("stage", { path: SAMPLE })).body.state).toBe("staged");
    expect((await post("unstage", { path: SAMPLE })).body.state).toBe("modified");
    expect((await post("discard", { path: SAMPLE })).body).toEqual({ path: SAMPLE, state: "clean" });
    expect(readFileSync(join(vaultRoot, SAMPLE), "utf8")).toBe(original);
  });

  describe("GET /diff context=full", () => {
    const lines = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`);
    beforeEach(async () => {
      write(SAMPLE, `${lines.join("\n")}\n`);
      await post("stage", { path: SAMPLE });
      await post("commit", { path: SAMPLE, message: "forty lines" });
      write(SAMPLE, `${lines.map((l) => (l === "line 20" ? "line twenty" : l)).join("\n")}\n`);
    });

    it("returns the whole file as context", async () => {
      const res = await request(app).get("/api/vault/git/diff").query({ path: SAMPLE, context: "full" });
      expect(res.status).toBe(200);
      expect(res.body.diff).toContain("@@ -1,40 +1,40 @@");
      expect(res.body.diff).toContain(" line 1\n");
      expect(res.body.diff).toContain(" line 40");
      expect(res.body.diff).toContain("-line 20\n+line twenty");
    });

    it("keeps git's default three lines of context without it", async () => {
      const res = await request(app).get("/api/vault/git/diff").query({ path: SAMPLE });
      expect(res.status).toBe(200);
      expect(res.body.diff).not.toContain(" line 1\n");
      expect(res.body.diff).toContain(" line 17\n");
    });

    it("rejects any other context value", async () => {
      const res = await request(app).get("/api/vault/git/diff").query({ path: SAMPLE, context: "5" });
      expect(res.status).toBe(400);
    });
  });

  describe("409 state errors carry code, path and state", () => {
    it("commit with nothing staged → NOTHING_STAGED", async () => {
      const before = head();
      const res = await post("commit", { path: SAMPLE, message: "nothing" });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: "NOTHING_STAGED", path: SAMPLE, state: "clean" });
      expect(res.body.error).toMatch(/nothing staged/i);
      expect(head()).toBe(before);
    });

    it("commit while modified-staged → UNSTAGED_CHANGES", async () => {
      write(SAMPLE, "v1\n");
      await post("stage", { path: SAMPLE });
      write(SAMPLE, "v2\n");
      const res = await post("commit", { path: SAMPLE, message: "m" });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: "UNSTAGED_CHANGES", state: "modified-staged" });
    });

    it("discard on an untracked file → UNTRACKED, file kept", async () => {
      write("00-Inbox/keep.md", "keep\n");
      const res = await post("discard", { path: "00-Inbox/keep.md" });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: "UNTRACKED", state: "untracked" });
      expect(existsSync(join(vaultRoot, "00-Inbox/keep.md"))).toBe(true);
    });

    it("discard on a clean file → NOTHING_TO_DISCARD", async () => {
      const res = await post("discard", { path: SAMPLE });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("NOTHING_TO_DISCARD");
    });
  });

  describe("request validation", () => {
    it.each(["stage", "unstage", "discard", "commit"])("POST %s without a path → 400 with issues", async (op) => {
      const res = await post(op, op === "commit" ? { message: "m" } : {});
      expect(res.status).toBe(400);
      expect(Array.isArray(res.body.issues)).toBe(true);
    });

    it.each(["", "   ", "\n\t"])("commit with an empty/blank message %j → 400", async (message) => {
      write(SAMPLE, "x\n");
      await post("stage", { path: SAMPLE });
      const before = head();
      const res = await post("commit", { path: SAMPLE, message });
      expect(res.status).toBe(400);
      expect(head()).toBe(before);
    });

    it("rejects a non-string path → 400", async () => {
      expect((await post("stage", { path: ["a.md", "b.md"] })).status).toBe(400);
    });

    it("unknown diff mode → 400", async () => {
      const res = await request(app).get("/api/vault/git/diff").query({ path: SAMPLE, mode: "bogus" });
      expect(res.status).toBe(400);
    });
  });

  it("nonexistent path → 404 on every write route", async () => {
    for (const op of ["stage", "unstage", "discard", "commit"]) {
      const res = await post(op, { path: "00-Inbox/missing.md", message: "m" });
      expect(res.status, op).toBe(404);
      expect(res.body.code).toBe("NOT_FOUND");
    }
  });

  it("discard on a reserved file → 403; stage/commit of it are allowed", async () => {
    write("index.md", "changed index\n");
    const res = await post("discard", { path: "index.md" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("RESERVED_FILE");
    expect(readFileSync(join(vaultRoot, "index.md"), "utf8")).toBe("changed index\n");
    expect((await post("stage", { path: "index.md" })).status).toBe(200);
    expect((await post("commit", { path: "index.md", message: "index" })).body.state).toBe("clean");
  });

  describe("path traversal on every git route → 400, no side effects", () => {
    const outside = join(tmpdir(), "vaultview-route-outside.md");
    const bad = ["../outside.md", "00-Inbox/../../outside.md", outside, ".git/config", "00-Inbox/../.git/HEAD"];

    it.each(["stage", "unstage", "discard", "commit"])("POST %s", async (op) => {
      writeFileSync(outside, "outside\n", "utf8");
      try {
        const before = head();
        for (const path of bad) {
          const res = await post(op, { path, message: "m" });
          expect(res.status, `${op} ${path}`).toBe(400);
          expect(res.body.code).toBe("INVALID_PATH");
        }
        expect(head()).toBe(before);
        expect(readFileSync(outside, "utf8")).toBe("outside\n");
        expect((await request(app).get("/api/vault/git/status")).body).toEqual([]);
      } finally {
        rmSync(outside, { force: true });
      }
    });

    it.each([
      ["status", {}],
      ["diff", {}],
      ["diff", { mode: "staged" }],
    ])("GET %s %j", async (route, extra) => {
      for (const path of bad) {
        const res = await request(app).get(`/api/vault/git/${route}`).query({ path, ...extra });
        expect(res.status, `${route} ${path}`).toBe(400);
      }
    });

    it("GET /api/vault/file refuses .git internals", async () => {
      const res = await request(app).get("/api/vault/file").query({ path: ".git/config" });
      expect(res.status).toBe(400);
    });
  });

  describe("diff", () => {
    it("mode=staged diffs HEAD→index; default mode is working", async () => {
      write(SAMPLE, "staged text\n");
      await post("stage", { path: SAMPLE });
      write(SAMPLE, "working text\n");

      const staged = await request(app).get("/api/vault/git/diff").query({ path: SAMPLE, mode: "staged" });
      expect(staged.status).toBe(200);
      expect(staged.body).toMatchObject({ path: SAMPLE, ref: "HEAD", mode: "staged" });
      expect(staged.body.diff).toContain("+staged text");
      expect(staged.body.diff).not.toContain("working text");

      const working = await request(app).get("/api/vault/git/diff").query({ path: SAMPLE });
      expect(working.body.mode).toBe("working");
      expect(working.body.diff).toContain("+working text");
    });

    it("rejects an option-shaped ref (no option injection) → 400 INVALID_REF", async () => {
      const target = join(vaultRoot, "injected.txt");
      const res = await request(app)
        .get("/api/vault/git/diff")
        .query({ path: SAMPLE, ref: `--output=${target}` });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("INVALID_REF");
      expect(existsSync(target)).toBe(false);
    });

    it("rejects an unknown ref → 400 INVALID_REF; accepts a real commit SHA", async () => {
      const unknown = await request(app).get("/api/vault/git/diff").query({ path: SAMPLE, ref: "no-such-branch" });
      expect(unknown.status).toBe(400);
      const sha = head();
      const ok = await request(app).get("/api/vault/git/diff").query({ path: SAMPLE, ref: sha });
      expect(ok.status).toBe(200);
      expect(ok.body.ref).toBe(sha);
    });
  });

  it("503 GIT_LOCKED with Retry-After when another process holds index.lock", async () => {
    write(SAMPLE, "x\n");
    const lock = join(vaultRoot, ".git", "index.lock");
    writeFileSync(lock, "", "utf8");
    try {
      const res = await post("stage", { path: SAMPLE });
      expect(res.status).toBe(503);
      expect(res.body.code).toBe("GIT_LOCKED");
      expect(res.headers["retry-after"]).toBe("1");
    } finally {
      rmSync(lock, { force: true });
    }
  }, 10_000);

  it("concurrent HTTP stages of different files all succeed", async () => {
    const files = Array.from({ length: 8 }, (_, i) => `00-Inbox/http ${i}.md`);
    files.forEach((f) => write(f, `${f}\n`));
    const results = await Promise.all(files.map((path) => post("stage", { path })));
    expect(results.map((r) => r.status)).toEqual(files.map(() => 200));
    expect(results.map((r) => r.body.state)).toEqual(files.map(() => "staged-new"));
  });

  it("tree annotates files in a new untracked folder and paths with spaces", async () => {
    write("10-Projects/brand new/deep note.md", "n\n");
    const res = await request(app).get("/api/vault/tree").query({ path: "10-Projects" });
    expect(res.status).toBe(200);
    const folder = res.body.find((n: { name: string }) => n.name === "brand new");
    expect(folder.children[0]).toMatchObject({ path: "10-Projects/brand new/deep note.md", gitStatus: "untracked" });
  });

  it("tree?gitStatus=false skips the status scan; the default still annotates", async () => {
    write("00-Inbox/fresh.md", "n\n");
    const fast = await request(app).get("/api/vault/tree").query({ gitStatus: "false" });
    expect(fast.status).toBe(200);
    expect(JSON.stringify(fast.body)).not.toContain("gitStatus");

    const full = await request(app).get("/api/vault/tree");
    const inbox = full.body.find((n: { name: string }) => n.name === "00-Inbox");
    expect(inbox.children.find((n: { name: string }) => n.name === "fresh.md")).toMatchObject({ gitStatus: "untracked" });

    const bad = await request(app).get("/api/vault/tree").query({ gitStatus: "nope" });
    expect(bad.status).toBe(400);
  });

  it("tree hides dot-entries over REST, but they still open by path", async () => {
    write(".agents/skills/demo/SKILL.md", "skill\n");
    write(".hidden-note.md", "h\n");
    write("00-Inbox/.secret.md", "s\n");
    const res = await request(app).get("/api/vault/tree").query({ gitStatus: "false" });
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(".agents");
    expect(text).not.toContain(".hidden-note.md");
    expect(text).not.toContain(".secret.md");
    expect(text).toContain("00-Inbox");

    const file = await request(app).get("/api/vault/file").query({ path: ".agents/skills/demo/SKILL.md" });
    expect(file.status).toBe(200);
  });

  it("health stays ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", vaultReachable: true, gitUsable: true });
  });
});
