import type { FrontmatterWarning, GitStatus } from "../lib/types.js";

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
  setBrowserOpen: (open: boolean) => void;
  toggleBrowser: () => void;
  setBrowserHeight: (height: number) => void;
  /** Opens the browser showing `folder` ("" is the vault root). */
  openBrowserAt: (folder: string) => void;
  setBrowserFolder: (folder: string) => void;
  setDiffLayout: (layout: DiffLayout) => void;
  setDiffCollapseUnchanged: (collapse: boolean) => void;
  toggleRecent: () => void;
  toggleGitPanel: () => void;
  addRecent: (path: string) => void;
  removeRecent: (path: string) => void;
}

export type AppState = FileSlice & EditorSlice & GitSlice & UiSlice;
