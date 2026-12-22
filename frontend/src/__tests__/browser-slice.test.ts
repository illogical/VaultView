import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TreeNode } from "../lib/types.js";
import { useAppStore } from "../store/index.js";
import { BROWSER_CACHE_KEY, loadBrowserCache } from "../store/browser-slice.js";

// The browser's tree cache (docs/features/2026-12-22-folder-column-chain-and-tree-cache.md):
// cache first, revalidate in the background, and change nothing when the answer is the same.

const INITIAL = useAppStore.getState();
const realFetch = globalThis.fetch;
const realStorage = globalThis.localStorage;
let urls: string[] = [];
let tree: TreeNode[];
let statuses: { path: string; status: string }[];
let fail = false;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  urls = [];
  fail = false;
  tree = [{ name: "a.md", path: "a.md", type: "file" }];
  statuses = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    if (fail) return json(500, { error: "down" });
    if (url.startsWith("/api/vault/tree")) return json(200, tree);
    if (url.startsWith("/api/vault/git/status")) return json(200, statuses);
    return json(404, {});
  }) as typeof fetch;
  useAppStore.setState(INITIAL, true);
});

afterEach(() => {
  globalThis.fetch = realFetch;
  Object.defineProperty(globalThis, "localStorage", { value: realStorage, configurable: true, writable: true });
});

const state = () => useAppStore.getState();

describe("browser slice", () => {
  it("loads the tree without git status, and the scan separately", async () => {
    statuses = [{ path: "a.md", status: "modified" }];
    await state().loadBrowser();
    expect(urls.sort()).toEqual(["/api/vault/git/status", "/api/vault/tree?gitStatus=false"]);
    expect(state().browserTree).toEqual(tree);
    expect(state().browserScan).toEqual({ "a.md": "modified" });
    expect(state().browserRevalidating).toBe(false);
  });

  it("concurrent loads share one request", async () => {
    await Promise.all([state().loadBrowser(), state().loadBrowser({ force: true })]);
    expect(urls).toHaveLength(2);
  });

  it("skips a revalidation within 10 s unless forced", async () => {
    await state().loadBrowser();
    await state().loadBrowser();
    expect(urls).toHaveLength(2);
    await state().loadBrowser({ force: true });
    expect(urls).toHaveLength(4);
  });

  it("an unchanged answer keeps the same tree object (no re-render)", async () => {
    await state().loadBrowser();
    const before = state().browserTree;
    const scanBefore = state().browserScan;
    await state().loadBrowser({ force: true });
    expect(state().browserTree).toBe(before);
    expect(state().browserScan).toBe(scanBefore);
  });

  it("a changed answer replaces the tree", async () => {
    await state().loadBrowser();
    tree = [...tree, { name: "b.md", path: "b.md", type: "file" }];
    await state().loadBrowser({ force: true });
    expect(state().browserTree?.map((n) => n.name)).toEqual(["a.md", "b.md"]);
  });

  it("a failed revalidation keeps the cache and flags it quietly", async () => {
    await state().loadBrowser();
    const before = state().browserTree;
    fail = true;
    await state().loadBrowser({ force: true });
    expect(state().browserTree).toBe(before);
    expect(state().browserTreeError).toBeNull();
    expect(state().browserRefreshFailed).toBe(true);

    fail = false;
    await state().loadBrowser({ force: true });
    expect(state().browserRefreshFailed).toBe(false);
  });

  it("a failure with nothing cached is an error", async () => {
    fail = true;
    await state().loadBrowser();
    expect(state().browserTree).toBeNull();
    expect(state().browserTreeError).toBe("down");
    expect(state().browserScanFailed).toBe(true);
  });
});

describe("loadBrowserCache", () => {
  function stubStorage(value: string | null) {
    Object.defineProperty(globalThis, "localStorage", {
      value: { getItem: (key: string) => (key === BROWSER_CACHE_KEY ? value : null), setItem: () => undefined },
      configurable: true,
      writable: true,
    });
  }

  it("reads a stored tree and scan", () => {
    stubStorage(JSON.stringify({ tree: [{ name: "a.md", path: "a.md", type: "file" }], scan: { "a.md": "untracked" } }));
    expect(loadBrowserCache()).toEqual({ tree: [{ name: "a.md", path: "a.md", type: "file" }], scan: { "a.md": "untracked" } });
  });

  it("ignores corrupt or wrongly shaped values", () => {
    stubStorage("{not json");
    expect(loadBrowserCache()).toBeNull();
    stubStorage(JSON.stringify({ tree: "nope" }));
    expect(loadBrowserCache()).toBeNull();
    stubStorage(JSON.stringify({ tree: [{ name: 1 }] }));
    expect(loadBrowserCache()).toBeNull();
  });
});
