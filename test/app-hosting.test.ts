import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.service.js";
import { createTestVault, destroyTestVault } from "./setup/create-test-vault.js";

describe("app hosting: health, API 404s, SPA fallback", () => {
  let vaultRoot: string;
  let distDir: string;
  const originalDist = config.frontendDist;

  beforeEach(() => {
    vaultRoot = createTestVault();
    config.vaultRoot = vaultRoot;
    distDir = mkdtempSync(join(tmpdir(), "vaultview-dist-"));
    mkdirSync(join(distDir, "assets"));
    writeFileSync(join(distDir, "index.html"), "<!doctype html><title>VaultView SPA</title>");
    writeFileSync(join(distDir, "assets", "app.js"), "console.log('app');");
    config.frontendDist = distDir;
  });

  afterEach(() => {
    destroyTestVault(vaultRoot);
    rmSync(distDir, { recursive: true, force: true });
    config.frontendDist = originalDist;
  });

  it("GET /api/health is ok when the vault and git are usable", async () => {
    const res = await request(createApp()).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", vaultReachable: true, gitUsable: true });
  });

  it("GET /api/health is 503 degraded when the vault is missing", async () => {
    config.vaultRoot = join(vaultRoot, "does-not-exist");
    const res = await request(createApp()).get("/api/health");
    expect(res.status).toBe(503);
    expect(res.body.status).toBe("degraded");
    expect(res.body.vaultReachable).toBe(false);
  });

  it("unknown /api routes return JSON 404, not the SPA", async () => {
    const res = await request(createApp()).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });

  it("serves built static assets", async () => {
    const res = await request(createApp()).get("/assets/app.js");
    expect(res.status).toBe(200);
    expect(res.text).toContain("console.log");
  });

  it("falls back to index.html for client routes", async () => {
    const res = await request(createApp()).get("/view").query({ path: "00-Inbox/x.md" });
    expect(res.status).toBe(200);
    expect(res.text).toContain("VaultView SPA");
  });
});
