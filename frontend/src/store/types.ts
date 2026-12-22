import type { UsageEntry, UsageKind } from "../lib/frecency.js";
import type { PaletteMode } from "../lib/palette-model.js";
import type { Via } from "../lib/usage-intent.js";
import type { FrontmatterWarning, GitStatus, TreeNode } from "../lib/types.js";

export type LoadState = "idle" | "loading" | "ready" | "error";

/** idle | saving | saved | error | stale (stale = the file changed on disk: 409 STALE). */
export type SaveState = "idle" | "saving" | "saved" | "error" | "stale";

export interface LoadedFile {
  path: string;
  frontmatter: Record<string, unknown>;
  mtimeMs: number;
  /** Last loaded or saved raw text. The view renders it; dirty means the draft differs from it. */
  content: string;
  gitStatus: GitStatus;
}

export interface FileSlice {
  file: LoadedFile | null;
  loadState: LoadState;
  loadError: string | null;
  loadFile: (path: string) => Promise<void>;
}

export interface EditorSlice {
  /** The editor buffer for the open file; null when no file is open. */
  draft: string | null;
  saveState: SaveState;
  saveError: string | null;
  warnings: FrontmatterWarning[];
  /** The disk mtime reported by a 409 STALE response. */
  staleMtimeMs: number | null;
  setDraft: (text: string) => void;
  /** Drops unsaved edits: the draft becomes the last saved text. Used after a confirmed leave. */
  revertDraft: () => void;
  /** Saves the draft. `overwrite` omits expectedMtimeMs (the "Overwrite" choice after STALE). */
  save: (options?: { overwrite?: boolean }) => Promise<boolean>;
  /** Reloads the open file from disk, replacing the draft (the caller confirms first). */
  reloadFromDisk: () => Promise<void>;
}

export interface GitSlice {
  /** Last known state per path. Updated from every git response and every save. */
  statusByPath: Record<string, GitStatus>;
  gitBusy: boolean;
  gitError: string | null;
  commitMessage: string;
  lastCommit: { path: string; commit: string; message: string } | null;
  statusOf: (path: string) => GitStatus | undefined;
  refreshStatus: (path: string) => Promise<void>;
  setCommitMessage: (message: string) => void;
  stage: (path: string) => Promise<void>;
  unstage: (path: string) => Promise<void>;
  discard: (path: string) => Promise<void>;
  commit: (path: string) => Promise<void>;
}

export type DiffLayout = "split" | "unified";

export interface UiSlice {
  /** The bottom file-browser panel. Open state and height persist in localStorage. */
  browserOpen: boolean;
  browserHeight: number;
  /** The folder the browser shows; null means the open file's folder (or the vault root). */
  browserFolder: string | null;
  diffLayout: DiffLayout;
  diffCollapseUnchanged: boolean;
  recentOpen: boolean;
  gitPanelOpen: boolean;
  /** Recently opened files, newest first, capped and persisted in localStorage. */
  recent: string[];
  /** Ctrl/⌘+B asked the browser to take focus; the column chain clears it once it has. */
  browserFocusPending: boolean;
  /** The "?" keyboard shortcuts overlay. */
  shortcutsOpen: boolean;
  setBrowserOpen: (open: boolean) => void;
  toggleBrowser: () => void;
  setBrowserHeight: (height: number) => void;
  /** Opens the browser showing `folder` ("" is the vault root). */
  openBrowserAt: (folder: string) => void;
  setBrowserFolder: (folder: string) => void;
  /** Asks the browser's column chain to take focus (it opens the browser too). */
  requestBrowserFocus: () => void;
  clearBrowserFocus: () => void;
  setShortcutsOpen: (open: boolean) => void;
  toggleShortcuts: () => void;
  setDiffLayout: (layout: DiffLayout) => void;
  setDiffCollapseUnchanged: (collapse: boolean) => void;
  toggleRecent: () => void;
  toggleGitPanel: () => void;
  addRecent: (path: string) => void;
  removeRecent: (path: string) => void;
}

/** The file browser's cached tree and git scan (browser-slice.ts). */
export interface BrowserSlice {
  /** The vault tree without dot-entries; null until first loaded (or read from the cache). */
  browserTree: TreeNode[] | null;
  /** Non-clean files from the last whole-vault scan; a path not listed is clean. null = not scanned yet. */
  browserScan: Record<string, GitStatus> | null;
  /** The tree failed to load and there is no cache to show. */
  browserTreeError: string | null;
  /** The scan failed and there is no cached scan. */
  browserScanFailed: boolean;
  /** A background revalidation failed; the cache is still shown. */
  browserRefreshFailed: boolean;
  browserRevalidating: boolean;
  browserFetchedAt: number | null;
  /** Revalidates in the background; skipped within 10 s of the last one unless forced. Concurrent calls share one request. */
  loadBrowser: (options?: { force?: boolean }) => Promise<void>;
}

/** The search palette and the usage that ranks it (usage-slice.ts). */
export interface UsageSlice {
  /** By path. Scores are as of each entry's `scoreAt`. */
  usage: Record<string, UsageEntry>;
  usageFetchedAt: number | null;
  /** The usage store answered with an error (503 off Bun); the palette still works, unranked. */
  usageUnavailable: boolean;
  paletteOpen: boolean;
  paletteMode: PaletteMode;
  /** Opens the palette in `mode`; called again in the same mode it closes. */
  togglePalette: (mode: PaletteMode) => void;
  closePalette: () => void;
  /** Loads usage, at most once a minute unless forced. */
  loadUsage: (options?: { force?: boolean }) => Promise<void>;
  /** Records one event: the local map updates at once, the server in the background. */
  recordUsage: (path: string, kind: UsageKind) => void;
  resetUsage: (path?: string) => Promise<void>;
  /** The open file changed (null: none). `via` says how it was reached (lib/usage-intent.ts). */
  noteVisit: (path: string | null, via: Via) => void;
  /** Called on a timer; counts the 10-second dwell. */
  noteTick: () => void;
  /** A successful editor save. */
  noteSaved: (path: string) => void;
}

export type AppState = FileSlice & EditorSlice & GitSlice & UiSlice & BrowserSlice & UsageSlice;
