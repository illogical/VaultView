import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { ConfigService, config } from "../src/config/config.service.js";
import {
  DAY_MS,
  EVENTS_KEEP_MS,
  USAGE_DB_FILE,
  USAGE_MERGE_MS,
  closeUsageStore,
  decayScore,
  getUsageStore,
  isInsideDir,
} from "../src/services/usage.service.js";
import { createTestVault, destroyTestVault } from "./setup/create-test-vault.js";

const onBun = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined";
const FILE = "00-Inbox/2026-01-01_sample-draft.md";
const T0 = Date.UTC(2026, 11, 1);

describe("usage math", () => {
  it("halves every 14 days", () => {
    expect(decayScore(8, T0, T0)).toBe(8);
    expect(decayScore(8, T0, T0 + 14 * DAY_MS)).toBeCloseTo(4);
    expect(decayScore(8, T0, T0 + 28 * DAY_MS)).toBeCloseTo(2);
    // A clock that went backwards never grows the score.
    expect(decayScore(8, T0, T0 - DAY_MS)).toBe(8);
  });

  it("tells whether a folder is inside another", () => {
    const root = join(tmpdir(), "vault");
    expect(isInsideDir(root, root)).toBe(true);
    expect(isInsideDir(join(root, "data"), root)).toBe(true);
    expect(isInsideDir(join(tmpdir(), "vault-data"), root)).toBe(false);
    expect(isInsideDir(tmpdir(), root)).toBe(false);
  });
});

describe.skipIf(!onBun)("usage store (bun:sqlite)", () => {
  let vaultRoot: string;
  let dataDir: string;

  beforeEach(() => {
    vaultRoot = createTestVault();
    dataDir = mkdtempSync(join(tmpdir(), "vaultview-test-data-"));
  });

  afterEach(async () => {
    await closeUsageStore();
    rmSync(dataDir, { recursive: true, force: true });
    destroyTestVault(vaultRoot);
  });

  it("opens in WAL mode, in the data folder", async () => {
    const store = await getUsageStore(dataDir, vaultRoot);
    expect(store.journalMode().toLowerCase()).toBe("wal");
    expect(readdirSync(dataDir)).toContain(USAGE_DB_FILE);
  });

  it("refuses a data folder inside the vault", async () => {
    await expect(getUsageStore(join(vaultRoot, "data"), vaultRoot)).rejects.toThrow(/outside the vault/);
  });

  it("weighs an edit as three views and decays between events", async () => {
    const store = await getUsageStore(dataDir, vaultRoot);
    store.record("a.md", "view", T0);
    store.record("b.md", "edit", T0);
    const later = T0 + 14 * DAY_MS;
    store.record("a.md", "view", later);
    const { files } = store.list(later);
    const a = files.find((f) => f.path === "a.md")!;
    const b = files.find((f) => f.path === "b.md")!;
    expect(a.score).toBeCloseTo(1.5); // 1 halved, plus 1
    expect(b.score).toBeCloseTo(1.5); // 3 halved
    expect(a.views).toBe(2);
    expect(b.edits).toBe(1);
    expect(a.lastAt).toBe(later);
  });

  it("merges a repeat of the same path and kind within 5 minutes", async () => {
    const store = await getUsageStore(dataDir, vaultRoot);
    store.record("a.md", "view", T0);
    expect(store.record("a.md", "view", T0 + 60_000).merged).toBe(true);
    expect(store.record("a.md", "edit", T0 + 60_000).merged).toBe(false); // another kind
    expect(store.record("a.md", "view", T0 + USAGE_MERGE_MS + 1).merged).toBe(false);
    const a = store.list(T0 + USAGE_MERGE_MS + 1).files[0]!;
    expect(a.views).toBe(2);
    expect(a.edits).toBe(1);
  });

  it("counts the last 30 days and five weekly buckets, oldest first", async () => {
    const store = await getUsageStore(dataDir, vaultRoot);
    const now = T0 + 60 * DAY_MS;
    store.record("a.md", "view", now - 40 * DAY_MS); // outside both
    store.record("a.md", "view", now - 31 * DAY_MS); // week 4 (oldest), not in 30 days
    store.record("a.md", "view", now - 8 * DAY_MS); // week 1
    store.record("a.md", "view", now - DAY_MS); // this week
    store.record("a.md", "edit", now - DAY_MS);
    const a = store.list(now).files[0]!;
    expect(a.count30d).toBe(3);
    expect(a.weeks).toEqual([1, 0, 0, 1, 2]);
  });

  it("prunes events after 90 days but keeps the file's score", async () => {
    const store = await getUsageStore(dataDir, vaultRoot);
    store.record("a.md", "view", T0);
    const later = T0 + EVENTS_KEEP_MS + DAY_MS;
    expect(store.prune(later, { force: true })).toBe(1);
    const a = store.list(later).files[0]!;
    expect(a.views).toBe(1);
    expect(a.score).toBeGreaterThan(0);
  });

  it("resets one path or everything", async () => {
    const store = await getUsageStore(dataDir, vaultRoot);
    store.record("a.md", "view", T0);
    store.record("b.md", "view", T0);
    store.record("c.md", "view", T0);
    expect(store.reset("a.md")).toBe(1);
    expect(store.list(T0).files.map((f) => f.path).sort()).toEqual(["b.md", "c.md"]);
    expect(store.reset()).toBe(2);
    expect(store.list(T0).files).toEqual([]);
  });
});

describe.skipIf(!onBun)("usage routes", () => {
  let vaultRoot: string;
  let dataDir: string;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    vaultRoot = createTestVault();
    dataDir = mkdtempSync(join(tmpdir(), "vaultview-test-data-"));
    config.vaultRoot = vaultRoot;
    config.dataDir = dataDir;
    app = createApp();
  });

  afterEach(async () => {
    await closeUsageStore();
    rmSync(dataDir, { recursive: true, force: true });
    destroyTestVault(vaultRoot);
  });

  it("records, lists and resets", async () => {
    const posted = await request(app).post("/api/usage/events").send({ path: FILE, kind: "view" });
    expect(posted.status).toBe(200);
    expect(posted.body).toMatchObject({ path: FILE, score: 1 });

    const listed = await request(app).get("/api/usage");
    expect(listed.status).toBe(200);
    expect(typeof listed.body.now).toBe("number");
    expect(listed.body.files).toHaveLength(1);
    expect(listed.body.files[0]).toMatchObject({ path: FILE, views: 1, edits: 0, count30d: 1 });
    expect(listed.body.files[0].weeks).toHaveLength(5);

    const reset = await request(app).delete("/api/usage").query({ path: FILE });
    expect(reset.body).toEqual({ reset: 1 });
    expect((await request(app).get("/api/usage")).body.files).toEqual([]);
  });

  it("resets everything with no path", async () => {
    await request(app).post("/api/usage/events").send({ path: FILE, kind: "edit" });
    expect((await request(app).delete("/api/usage")).body).toEqual({ reset: 1 });
  });

  it("rejects a bad body, a path outside the vault and a missing file", async () => {
    expect((await request(app).post("/api/usage/events").send({ path: FILE, kind: "open" })).status).toBe(400);
    const traversal = await request(app).post("/api/usage/events").send({ path: "../outside.md", kind: "view" });
    expect(traversal.status).toBe(400);
    expect(traversal.body.code).toBe("INVALID_PATH");
    const missing = await request(app).post("/api/usage/events").send({ path: "00-Inbox/nope.md", kind: "view" });
    expect(missing.status).toBe(404);
    expect(readdirSync(vaultRoot)).not.toContain(USAGE_DB_FILE);
  });

  it("answers 503 when DATA_DIR is inside the vault", async () => {
    config.dataDir = join(vaultRoot, "data");
    const res = await request(app).get("/api/usage");
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("USAGE_UNAVAILABLE");
  });
});

describe("DATA_DIR config", () => {
  const keys = ["VAULT_ROOT", "DATA_DIR"] as const;
  let saved: Record<string, string | undefined>;
  beforeEach(() => {
    saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  });
  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  const load = () => new ConfigService().load({ envPath: join(tmpdir(), "no-such.env"), force: true });

  it("reads DATA_DIR and refuses one inside the vault", () => {
    const vault = join(tmpdir(), "vv-vault");
    process.env["VAULT_ROOT"] = vault;
    process.env["DATA_DIR"] = join(tmpdir(), "vv-data");
    expect(load().dataDir).toBe(join(tmpdir(), "vv-data"));
    process.env["DATA_DIR"] = join(vault, ".vaultview");
    expect(load).toThrow(/outside the vault/);
  });
});
