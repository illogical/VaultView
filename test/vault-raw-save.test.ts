import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.service.js";
import { collectFrontmatterIssues, isReservedFile } from "../src/services/vault-file.service.js";
import { createTestVault, destroyTestVault, gitOut } from "./setup/create-test-vault.js";

const SAMPLE = "00-Inbox/2026-01-01_sample-draft.md";

const COMPLIANT = [
  "---",
  "type: note",
  "title: Sample draft",
  "description: d",
  "tags:",
  "  - Draft",
  "  - Notes",
  "created: 2020-01-01",
  "updated: 2020-01-01",
  "status: draft",
  "owner: Matt / Agent",
  "---",
  "",
  "Body.",
  "",
].join("\n");

// Unknown tag, bad status, stale `updated`, odd key order and spacing that a
// re-serializer would normalize: all must survive byte-for-byte.
const NON_COMPLIANT = [
  "---",
  "status:   wip",
  "tags: [NotARealTag]",
  "type: note",
  "updated: 1999-12-31",
  "---",
  "",
  "Hand-edited   body with  odd spacing.",
  "",
].join("\n");

function setup() {
  let vaultRoot = "";
  let app: ReturnType<typeof createApp>;
  const ctx = {
    get root() {
      return vaultRoot;
    },
    get app() {
      return app;
    },
    abs: (rel: string) => join(vaultRoot, rel),
    read: (rel: string) => readFileSync(join(vaultRoot, rel), "utf8"),
    write(rel: string, content: string) {
      mkdirSync(dirname(join(vaultRoot, rel)), { recursive: true });
      writeFileSync(join(vaultRoot, rel), content, "utf8");
    },
    save: (body: object) => request(app).put("/api/vault/file/raw").send(body),
    init(options?: Parameters<typeof createTestVault>[0]) {
      vaultRoot = createTestVault(options);
      config.vaultRoot = vaultRoot;
      app = createApp();
    },
  };
  return ctx;
}

describe("PUT /api/vault/file/raw (lenient editor save)", () => {
  const t = setup();
  beforeEach(() => t.init());
  afterEach(() => destroyTestVault(t.root));

  it("writes non-compliant content verbatim and reports every problem as a warning", async () => {
    const res = await t.save({ path: SAMPLE, content: NON_COMPLIANT });
    expect(res.status).toBe(200);
    expect(t.read(SAMPLE)).toBe(NON_COMPLIANT);
    expect(res.body.path).toBe(SAMPLE);
    expect(res.body.gitStatus).toBe("modified");
    expect(res.body.lineEndings).toBe("lf");
    expect(res.body.frontmatterWarnings.map((w: { field: string }) => w.field)).toEqual(["tags", "status"]);
  });

  it("does not rewrite `updated` (or anything else) in compliant content", async () => {
    const res = await t.save({ path: SAMPLE, content: COMPLIANT });
    expect(res.status).toBe(200);
    expect(res.body.frontmatterWarnings).toEqual([]);
    expect(t.read(SAMPLE)).toBe(COMPLIANT);
    expect(t.read(SAMPLE)).toContain("updated: 2020-01-01");
  });

  it("saves content with no frontmatter, warning about it", async () => {
    const res = await t.save({ path: SAMPLE, content: "just text\n" });
    expect(res.status).toBe(200);
    expect(t.read(SAMPLE)).toBe("just text\n");
    expect(res.body.frontmatterWarnings).toEqual([{ field: "frontmatter", message: "No YAML frontmatter block" }]);
  });

  it("saves unparseable YAML, warning about it", async () => {
    const broken = "---\ntype: [unclosed\n---\nbody\n";
    const res = await t.save({ path: SAMPLE, content: broken });
    expect(res.status).toBe(200);
    expect(t.read(SAMPLE)).toBe(broken);
    expect(res.body.frontmatterWarnings).toEqual([{ field: "frontmatter", message: "Unparseable YAML frontmatter" }]);
  });

  it("saves an empty file", async () => {
    const res = await t.save({ path: SAMPLE, content: "" });
    expect(res.status).toBe(200);
    expect(t.read(SAMPLE)).toBe("");
  });

  it("refuses reserved files with 403, unchanged", async () => {
    for (const rel of ["index.md", "00-Inbox/log.md", "20-Knowledge/index.md"]) {
      t.write(rel, "original\n");
      const res = await t.save({ path: rel, content: "overwrite" });
      expect(res.status, rel).toBe(403);
      expect(t.read(rel)).toBe("original\n");
    }
  });

  it("refuses traversal, absolute-outside and .git paths with 400", async () => {
    const outside = join(tmpdir(), "vaultview-raw-outside.md");
    writeFileSync(outside, "outside\n", "utf8");
    for (const path of ["../outside.md", "00-Inbox/../../outside.md", outside, ".git/config", ".git/HEAD.md"]) {
      const res = await t.save({ path, content: "pwned" });
      expect(res.status, path).toBe(400);
    }
    expect(readFileSync(outside, "utf8")).toBe("outside\n");
    expect(t.read(".git/HEAD")).not.toContain("pwned");
  });

  it("refuses non-markdown targets with 400", async () => {
    t.write(".obsidian/workspace.json", "{}");
    t.write(".gitignore", "x\n");
    for (const path of [".obsidian/workspace.json", ".gitignore"]) {
      expect((await t.save({ path, content: "pwned" })).status, path).toBe(400);
    }
    expect(t.read(".gitignore")).toBe("x\n");
  });

  it("404s for a nonexistent file (creation stays POST /api/vault/file)", async () => {
    const res = await t.save({ path: "00-Inbox/new.md", content: "x" });
    expect(res.status).toBe(404);
  });

  it("400s on a missing content field or a non-integer expectedMtimeMs", async () => {
    expect((await t.save({ path: SAMPLE })).status).toBe(400);
    expect((await t.save({ path: SAMPLE, content: "x", expectedMtimeMs: "123" })).status).toBe(400);
    expect((await t.save({ path: SAMPLE, content: "x", expectedMtimeMs: 1.5 })).status).toBe(400);
  });

  describe("expectedMtimeMs (concurrent-edit guard)", () => {
    it("GET /api/vault/file returns mtimeMs, and saving with it succeeds and returns the new mtime", async () => {
      const loaded = await request(t.app).get("/api/vault/file").query({ path: SAMPLE });
      expect(Number.isInteger(loaded.body.mtimeMs)).toBe(true);

      const first = await t.save({ path: SAMPLE, content: "first save\n", expectedMtimeMs: loaded.body.mtimeMs });
      expect(first.status).toBe(200);
      expect(t.read(SAMPLE)).toBe("first save\n");

      // The returned mtime is what the next save must present.
      const past = new Date(Date.now() - 60_000);
      utimesSync(t.abs(SAMPLE), past, past); // make the next write's mtime unambiguously different
      const reloaded = await request(t.app).get("/api/vault/file").query({ path: SAMPLE });
      const second = await t.save({ path: SAMPLE, content: "second save\n", expectedMtimeMs: reloaded.body.mtimeMs });
      expect(second.status).toBe(200);
      expect(second.body.mtimeMs).not.toBe(reloaded.body.mtimeMs);
    });

    it("409 STALE when the file changed since load (e.g. Obsidian), leaving the other edit intact", async () => {
      const loaded = await request(t.app).get("/api/vault/file").query({ path: SAMPLE });
      t.write(SAMPLE, "edited in Obsidian\n");
      const later = new Date(loaded.body.mtimeMs + 5_000);
      utimesSync(t.abs(SAMPLE), later, later);

      const res = await t.save({ path: SAMPLE, content: "editor save\n", expectedMtimeMs: loaded.body.mtimeMs });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: "STALE", path: SAMPLE, currentMtimeMs: later.getTime() });
      expect(t.read(SAMPLE)).toBe("edited in Obsidian\n");
    });

    it("without expectedMtimeMs the save is unconditional", async () => {
      t.write(SAMPLE, "someone else\n");
      expect((await t.save({ path: SAMPLE, content: "mine\n" })).status).toBe(200);
      expect(t.read(SAMPLE)).toBe("mine\n");
    });

    it("two overlapping saves with the same expectedMtimeMs: exactly one wins, the other gets 409", async () => {
      const loaded = await request(t.app).get("/api/vault/file").query({ path: SAMPLE });
      const past = new Date(loaded.body.mtimeMs - 60_000);
      utimesSync(t.abs(SAMPLE), past, past);
      const expected = past.getTime();

      const [a, b] = await Promise.all([
        t.save({ path: SAMPLE, content: "tab A\n", expectedMtimeMs: expected }),
        t.save({ path: SAMPLE, content: "tab B\n", expectedMtimeMs: expected }),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const winner = a.status === 200 ? "tab A\n" : "tab B\n";
      expect(t.read(SAMPLE)).toBe(winner);
    });
  });

  it("a saved file then stages and commits through the git routes", async () => {
    await t.save({ path: SAMPLE, content: COMPLIANT });
    expect((await request(t.app).post("/api/vault/git/stage").send({ path: SAMPLE })).body.state).toBe("staged");
    const commit = await request(t.app).post("/api/vault/git/commit").send({ path: SAMPLE, message: "editor save" });
    expect(commit.body.state).toBe("clean");
    expect(gitOut(t.root, ["show", `HEAD:${SAMPLE}`])).toBe(COMPLIANT);
  });
});

describe("raw save on a CRLF checkout with core.autocrlf=true", () => {
  const t = setup();
  beforeEach(() => t.init({ autocrlf: true, crlf: true }));
  afterEach(() => destroyTestVault(t.root));

  it("saving the unchanged text as LF (what a textarea yields) keeps CRLF on disk and git clean", async () => {
    const onDisk = t.read(SAMPLE);
    expect(onDisk).toContain("\r\n");
    const res = await t.save({ path: SAMPLE, content: onDisk.replace(/\r\n/g, "\n") });
    expect(res.status).toBe(200);
    expect(res.body.lineEndings).toBe("crlf");
    expect(t.read(SAMPLE)).toBe(onDisk);
    expect(res.body.gitStatus).toBe("clean");
    expect((await request(t.app).get("/api/vault/git/status")).body).toEqual([]);
  });

  it("a real LF edit is written as CRLF and shows a real, ^M-free diff", async () => {
    const lf = t.read(SAMPLE).replace(/\r\n/g, "\n") + "New line.\n";
    const res = await t.save({ path: SAMPLE, content: lf });
    expect(res.body.gitStatus).toBe("modified");
    expect(t.read(SAMPLE)).toBe(lf.replace(/\n/g, "\r\n"));
    const diff = await request(t.app).get("/api/vault/git/diff").query({ path: SAMPLE });
    expect(diff.body.diff).toContain("+New line.");
    expect(diff.body.diff).not.toContain("\r");
  });

  it("content that already contains CR is written untouched", async () => {
    const mixed = "---\r\ntype: note\n---\r\nbody\n";
    await t.save({ path: SAMPLE, content: mixed });
    expect(t.read(SAMPLE)).toBe(mixed);
  });

  it("an LF file stays LF", async () => {
    t.write("00-Inbox/lf.md", "a\nb\n");
    gitOut(t.root, ["add", "--", "00-Inbox/lf.md"]);
    gitOut(t.root, ["commit", "-q", "-m", "lf file"]);
    const res = await t.save({ path: "00-Inbox/lf.md", content: "a\nb\nc\n" });
    expect(res.body.lineEndings).toBe("lf");
    expect(t.read("00-Inbox/lf.md")).toBe("a\nb\nc\n");
  });
});

describe("GET /api/vault/file returns the raw text for the editor", () => {
  const t = setup();
  beforeEach(() => t.init({ autocrlf: true, crlf: true }));
  afterEach(() => destroyTestVault(t.root));

  it("content is the exact bytes on disk (CRLF kept, frontmatter included)", async () => {
    const res = await request(t.app).get("/api/vault/file").query({ path: SAMPLE });
    expect(res.status).toBe(200);
    expect(res.body.content).toBe(t.read(SAMPLE));
    expect(res.body.content).toContain("\r\n");
    expect(res.body.content.startsWith("---")).toBe(true);
  });

  it("content round-trips: load, then save it unchanged with the returned mtime", async () => {
    const loaded = await request(t.app).get("/api/vault/file").query({ path: SAMPLE });
    const saved = await t.save({
      path: SAMPLE,
      content: loaded.body.content,
      expectedMtimeMs: loaded.body.mtimeMs,
    });
    expect(saved.status).toBe(200);
    expect(t.read(SAMPLE)).toBe(loaded.body.content);
    expect(saved.body.gitStatus).toBe("clean");
  });

  it("the shared readVaultFile record (what MCP vault_read_file serializes) has no content or mtimeMs", async () => {
    const { readVaultFile } = await import("../src/services/vault-file.service.js");
    const record = readVaultFile(t.root, SAMPLE);
    expect(Object.keys(record).sort()).toEqual(["body", "frontmatter", "path"]);
  });
});

describe("strict PUT /api/vault/file is unchanged for agents", () => {
  const t = setup();
  beforeEach(() => t.init());
  afterEach(() => destroyTestVault(t.root));

  it("still rejects non-compliant content with 400 and does not write it", async () => {
    const before = t.read(SAMPLE);
    const res = await request(t.app).put("/api/vault/file").send({ path: SAMPLE, content: NON_COMPLIANT });
    expect(res.status).toBe(400);
    expect(res.body.issues[0].path).toEqual(["tags"]);
    expect(t.read(SAMPLE)).toBe(before);
  });

  it("still rejects a missing type with 422", async () => {
    const res = await request(t.app).put("/api/vault/file").send({ path: SAMPLE, content: "---\ntitle: x\n---\nb" });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("Frontmatter is missing a non-empty 'type'");
  });

  it("still rejects a bad status after valid tags with the same message", async () => {
    const res = await request(t.app)
      .put("/api/vault/file")
      .send({ path: SAMPLE, content: COMPLIANT.replace("status: draft", "status: wip") });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: "Invalid status: must be draft, stable, or deprecated" });
  });

  it("still rewrites `updated` on a compliant replace", async () => {
    const res = await request(t.app).put("/api/vault/file").send({ path: SAMPLE, content: COMPLIANT });
    expect(res.status).toBe(200);
    expect(res.body.frontmatter.updated).not.toBe("2020-01-01");
    expect(t.read(SAMPLE)).not.toContain("updated: 2020-01-01");
  });
});

describe("isReservedFile", () => {
  it.each(["index.md", "INDEX.md", "Index.MD", "a/b/log.md", "a\\b\\LOG.md"])("%s is reserved", (p) => {
    expect(isReservedFile(p)).toBe(true);
  });
  it.each(["index.md.bak", "my-index.md", "logs.md", "index/x.md"])("%s is not reserved", (p) => {
    expect(isReservedFile(p)).toBe(false);
  });
});

describe("collectFrontmatterIssues", () => {
  it.each([
    ["compliant", COMPLIANT, []],
    ["missing type", COMPLIANT.replace("type: note\n", ""), ["type"]],
    ["blank type", COMPLIANT.replace("type: note", "type: '  '"), ["type"]],
    ["one tag", COMPLIANT.replace("  - Notes\n", ""), ["tags"]],
    ["unknown tag", COMPLIANT.replace("  - Notes", "  - Nope"), ["tags"]],
    ["bad status", COMPLIANT.replace("status: draft", "status: wip"), ["status"]],
    ["everything wrong", "---\nfoo: bar\n---\n", ["type", "tags", "status"]],
  ] as const)("%s → %j", (_name, content, fields) => {
    expect(collectFrontmatterIssues(content).map((w) => w.field)).toEqual(fields);
  });
});
