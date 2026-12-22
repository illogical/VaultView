import type { StateCreator } from "zustand";
import { api, messageOf } from "../lib/api.js";
import type { GitStatus, TreeNode } from "../lib/types.js";
import type { AppState, BrowserSlice } from "./types.js";

/**
 * The file browser's tree and git scan, cached so the panel opens at once
 * (docs/features/2026-12-22-folder-column-chain-and-tree-cache.md). The cache
 * is shown first and revalidated in the background; state changes only when
 * the server's answer differs from what is shown.
 */

export const BROWSER_CACHE_KEY = "vaultview.browserCache.v1";
/** A revalidation this soon after the last one is skipped, unless forced. */
export const REVALIDATE_INTERVAL_MS = 10_000;

interface BrowserCache {
  tree: TreeNode[];
  scan: Record<string, GitStatus> | null;
}

function isTree(value: unknown): value is TreeNode[] {
  return (
    Array.isArray(value) &&
    value.every((n) => typeof n === "object" && n !== null && typeof n.name === "string" && typeof n.path === "string")
  );
}

/** The stored cache, or null when missing or malformed (a stale shape is never trusted). */
export function loadBrowserCache(): BrowserCache | null {
  try {
    const raw = globalThis.localStorage?.getItem(BROWSER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { tree?: unknown; scan?: unknown };
    if (!isTree(parsed.tree)) return null;
    const scan = parsed.scan && typeof parsed.scan === "object" ? (parsed.scan as Record<string, GitStatus>) : null;
    return { tree: parsed.tree, scan };
  } catch {
    return null;
  }
}

function saveBrowserCache(cache: BrowserCache): void {
  try {
    globalThis.localStorage?.setItem(BROWSER_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Best effort: quota or private mode leaves the cache session-only.
  }
}

export const createBrowserSlice: StateCreator<AppState, [], [], BrowserSlice> = (set, get) => {
  const cached = loadBrowserCache();
  let inFlight: Promise<void> | null = null;

  const persist = () => {
    const { browserTree, browserScan } = get();
    if (browserTree) saveBrowserCache({ tree: browserTree, scan: browserScan });
  };

  const revalidate = async () => {
    set({ browserRevalidating: true });
    // Compared as JSON (~80 KB, well under a millisecond) so an unchanged answer changes nothing.
    // The tree is shown as soon as it arrives (about 0.5 s); the git scan (about 1.5 s) follows.
    const treeRequest = api.getTree(undefined, { gitStatus: false }).then((tree) => {
      const shown = get().browserTree;
      if (!shown || JSON.stringify(tree) !== JSON.stringify(shown)) {
        set({ browserTree: tree, browserTreeError: null });
        persist();
      } else if (get().browserTreeError) {
        set({ browserTreeError: null });
      }
      return tree;
    });
    const [treeResult, scanResult] = await Promise.allSettled([treeRequest, api.getAllStatuses()]);
    const patch: Partial<AppState> = { browserRevalidating: false, browserFetchedAt: Date.now() };
    let failed = false;
    const { browserScan: shownScan } = get();

    // A tree that arrived was applied above; only a failure is handled here.
    if (treeResult.status === "rejected") {
      if (get().browserTree) failed = true; // keep showing the cache
      else patch.browserTreeError = messageOf(treeResult.reason);
    }

    if (scanResult.status === "fulfilled") {
      const scan = Object.fromEntries(scanResult.value.map((e) => [e.path, e.status]));
      if (!shownScan || JSON.stringify(scan) !== JSON.stringify(shownScan)) patch.browserScan = scan;
      if (get().browserScanFailed) patch.browserScanFailed = false;
    } else if (get().browserScan) {
      failed = true;
    } else {
      patch.browserScanFailed = true;
    }

    if (failed !== get().browserRefreshFailed) patch.browserRefreshFailed = failed;
    set(patch);
    if ("browserScan" in patch) persist();
  };

  return {
    browserTree: cached?.tree ?? null,
    browserScan: cached?.scan ?? null,
    browserTreeError: null,
    browserScanFailed: false,
    browserRefreshFailed: false,
    browserRevalidating: false,
    browserFetchedAt: null,

    loadBrowser: (options = {}) => {
      if (inFlight) return inFlight;
      const last = get().browserFetchedAt;
      if (!options.force && last !== null && Date.now() - last < REVALIDATE_INTERVAL_MS) return Promise.resolve();
      inFlight = revalidate().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
  };
};
