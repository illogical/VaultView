import type { StateCreator } from "zustand";
import type { AppState, UiSlice } from "./types.js";

export const RECENT_STORAGE_KEY = "vaultview.recentFiles";
export const RECENT_LIMIT = 10;

/** localStorage may be missing (Node tests, private modes); the recent list is then session-only. */
function loadRecent(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((p): p is string => typeof p === "string").slice(0, RECENT_LIMIT)
      : [];
  } catch {
    return [];
  }
}

function saveRecent(recent: string[]): void {
  try {
    globalThis.localStorage?.setItem(RECENT_STORAGE_KEY, JSON.stringify(recent));
  } catch {
    // Best effort only.
  }
}

export const createUiSlice: StateCreator<AppState, [], [], UiSlice> = (set, get) => ({
  browserOpen: false,
  recentOpen: true,
  gitPanelOpen: true,
  recent: loadRecent(),

  setBrowserOpen: (open: boolean) => set({ browserOpen: open }),
  toggleRecent: () => set((s) => ({ recentOpen: !s.recentOpen })),
  toggleGitPanel: () => set((s) => ({ gitPanelOpen: !s.gitPanelOpen })),

  addRecent: (path: string) => {
    const recent = [path, ...get().recent.filter((p) => p !== path)].slice(0, RECENT_LIMIT);
    saveRecent(recent);
    set({ recent });
  },

  removeRecent: (path: string) => {
    const recent = get().recent.filter((p) => p !== path);
    saveRecent(recent);
    set({ recent });
  },
});
