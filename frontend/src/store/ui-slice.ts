import type { StateCreator } from "zustand";
import type { AppState, DiffLayout, UiSlice } from "./types.js";

export const RECENT_STORAGE_KEY = "vaultview.recentFiles";
export const RECENT_LIMIT = 10;
export const PREFS_STORAGE_KEY = "vaultview.uiPrefs";

/** The bottom file browser's height bounds, in pixels. The upper bound is also capped to 75% of the window when used. */
export const BROWSER_MIN_HEIGHT = 160;
export const BROWSER_DEFAULT_HEIGHT = 320;

/** Layout choices kept across visits. */
interface UiPrefs {
  browserOpen: boolean;
  browserHeight: number;
  diffLayout: DiffLayout;
  diffCollapseUnchanged: boolean;
}

const DEFAULT_PREFS: UiPrefs = {
  browserOpen: false,
  browserHeight: BROWSER_DEFAULT_HEIGHT,
  diffLayout: "split",
  diffCollapseUnchanged: true,
};

/** localStorage may be missing (Node tests, private modes); the value is then session-only. */
function load<T>(key: string): T | null {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function save(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Best effort only.
  }
}

function loadRecent(): string[] {
  const parsed = load<unknown>(RECENT_STORAGE_KEY);
  return Array.isArray(parsed)
    ? parsed.filter((p): p is string => typeof p === "string").slice(0, RECENT_LIMIT)
    : [];
}

/** Stored prefs, each field checked, so a stale or hand-edited value falls back to its default. */
function loadPrefs(): UiPrefs {
  const raw = load<Partial<Record<keyof UiPrefs, unknown>>>(PREFS_STORAGE_KEY) ?? {};
  return {
    browserOpen: typeof raw.browserOpen === "boolean" ? raw.browserOpen : DEFAULT_PREFS.browserOpen,
    browserHeight:
      typeof raw.browserHeight === "number" && Number.isFinite(raw.browserHeight)
        ? Math.max(BROWSER_MIN_HEIGHT, raw.browserHeight)
        : DEFAULT_PREFS.browserHeight,
    diffLayout: raw.diffLayout === "unified" || raw.diffLayout === "split" ? raw.diffLayout : DEFAULT_PREFS.diffLayout,
    diffCollapseUnchanged:
      typeof raw.diffCollapseUnchanged === "boolean" ? raw.diffCollapseUnchanged : DEFAULT_PREFS.diffCollapseUnchanged,
  };
}

export const createUiSlice: StateCreator<AppState, [], [], UiSlice> = (set, get) => {
  const prefs = loadPrefs();

  /** Sets prefs and stores the whole set. */
  const setPrefs = (patch: Partial<UiPrefs>) => {
    set(patch);
    const s = get();
    save(PREFS_STORAGE_KEY, {
      browserOpen: s.browserOpen,
      browserHeight: s.browserHeight,
      diffLayout: s.diffLayout,
      diffCollapseUnchanged: s.diffCollapseUnchanged,
    } satisfies UiPrefs);
  };

  return {
    ...prefs,
    browserFolder: null,
    recentOpen: true,
    gitPanelOpen: true,
    recent: loadRecent(),
    browserFocusPending: false,
    shortcutsOpen: false,

    setBrowserOpen: (open: boolean) => setPrefs({ browserOpen: open }),
    toggleBrowser: () => setPrefs({ browserOpen: !get().browserOpen }),
    setBrowserHeight: (height: number) => setPrefs({ browserHeight: Math.max(BROWSER_MIN_HEIGHT, Math.round(height)) }),
    openBrowserAt: (folder: string) => {
      set({ browserFolder: folder });
      setPrefs({ browserOpen: true });
    },
    setBrowserFolder: (folder: string) => set({ browserFolder: folder }),
    requestBrowserFocus: () => {
      set({ browserFocusPending: true });
      if (!get().browserOpen) setPrefs({ browserOpen: true });
    },
    clearBrowserFocus: () => set({ browserFocusPending: false }),
    setShortcutsOpen: (open: boolean) => set({ shortcutsOpen: open }),
    toggleShortcuts: () => set((s) => ({ shortcutsOpen: !s.shortcutsOpen })),
    setDiffLayout: (layout: DiffLayout) => setPrefs({ diffLayout: layout }),
    setDiffCollapseUnchanged: (collapse: boolean) => setPrefs({ diffCollapseUnchanged: collapse }),
    toggleRecent: () => set((s) => ({ recentOpen: !s.recentOpen })),
    toggleGitPanel: () => set((s) => ({ gitPanelOpen: !s.gitPanelOpen })),

    addRecent: (path: string) => {
      const recent = [path, ...get().recent.filter((p) => p !== path)].slice(0, RECENT_LIMIT);
      save(RECENT_STORAGE_KEY, recent);
      set({ recent });
    },

    removeRecent: (path: string) => {
      const recent = get().recent.filter((p) => p !== path);
      save(RECENT_STORAGE_KEY, recent);
      set({ recent });
    },
  };
};
