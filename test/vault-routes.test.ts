import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.service.js";
import { createTestVault, destroyTestVault } from "./setup/create-test-vault.js";

describe("REST routes", () => {
  let vaultRoot: string;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    vaultRoot = createTestVault();
    config.vaultRoot = vaultRoot;
    app = createApp();
  });

  afterEach(() => {
    destroyTestVault(vaultRoot);
  });

  it("GET /api/vault/tree lists the vault", async () => {
    const res = await request(app).get("/api/vault/tree");
    expect(res.status).toBe(200);
    const names = res.body.map((n: { name: string }) => n.name);
    expect(names).toContain("00-Inbox");
  });

  it("GET /api/vault/tree gives each file its mtimeMs, with or without git status", async () => {
    for (const gitStatus of ["true", "false"]) {
      const res = await request(app).get("/api/vault/tree").query({ gitStatus });
      const inbox = res.body.find((n: { name: string }) => n.name === "00-Inbox");
      const file = inbox.children.find((n: { type: string }) => n.type === "file");
      expect(Number.isInteger(file.mtimeMs)).toBe(true);
      expect(file.mtimeMs).toBeGreaterThan(Date.UTC(2020, 0, 1));
      expect(inbox.mtimeMs).toBeUndefined();
    }
  });

  it("GET /api/vault/file reads a file with git status", async () => {
    const res = await request(app)
      .get("/api/vault/file")
      .query({ path: "00-Inbox/2026-01-01_sample-draft.md" });
    expect(res.status).toBe(200);
    expect(res.body.gitStatus).toBe("clean");
    expect(res.body.frontmatter.type).toBe("note");
  });

  it("GET /api/vault/file 404s on missing file", async () => {
    const res = await request(app).get("/api/vault/file").query({ path: "00-Inbox/nope.md" });
    expect(res.status).toBe(404);
  });

  it("GET /api/vault/git/status returns entries", async () => {
    const res = await request(app).get("/api/vault/git/status");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it("GET /api/vault/git/diff returns a diff shape", async () => {
    const res = await request(app)
      .get("/api/vault/git/diff")
      .query({ path: "00-Inbox/2026-01-01_sample-draft.md" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ path: "00-Inbox/2026-01-01_sample-draft.md", ref: "HEAD" });
  });

  it("POST /api/vault/file creates a file", async () => {
    const res = await request(app)
      .post("/api/vault/file")
      .send({
        type: "note",
        title: "Route Created Doc",
        description: "created via route test",
        tags: ["Draft", "Notes"],
        body: "hello",
        status: "draft",
        owner: "Matt / Agent",
      });
    expect(res.status).toBe(201);
    expect(res.body.path).toMatch(/route-created-doc\.md$/);
  });

  it("POST /api/vault/file rejects an unknown tag with 400", async () => {
    const res = await request(app)
      .post("/api/vault/file")
      .send({
        type: "note",
        title: "Bad Tag Doc",
        description: "d",
        tags: ["NotARealTag", "Draft"],
        body: "b",
      });
    expect(res.status).toBe(400);
  });

  it("POST /api/vault/file rejects targeting a reserved file via pathOverride with 403", async () => {
    const res = await request(app)
      .post("/api/vault/file")
      .send({
        type: "note",
        title: "index",
        description: "d",
        tags: ["Draft", "Notes"],
        body: "b",
        pathOverride: "index.md",
      });
    expect(res.status).toBe(403);
  });

  it("PUT /api/vault/file 404s for a nonexistent path", async () => {
    const res = await request(app)
      .put("/api/vault/file")
      .send({ path: "00-Inbox/does-not-exist.md", content: "---\ntype: note\n---\nbody" });
    expect(res.status).toBe(404);
  });

  it("PUT /api/vault/file replaces content and preserves created", async () => {
    const content = [
      "---",
      "type: note",
      "title: Sample draft",
      "description: updated",
      "tags:",
      "  - Draft",
      "  - Notes",
      "created: 2020-01-01",
      "updated: 2020-01-01",
      "status: draft",
      "owner: Matt / Agent",
      "---",
      "",
      "New body via route.",
    ].join("\n");

    const res = await request(app)
      .put("/api/vault/file")
      .send({ path: "00-Inbox/2026-01-01_sample-draft.md", content });
    expect(res.status).toBe(200);
    expect(res.body.frontmatter.created).toBe("2020-01-01");
    expect(res.body.frontmatter.updated).not.toBe("2020-01-01");
  });
});
