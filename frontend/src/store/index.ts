import { create } from "zustand";
import { isDirty } from "../lib/markdown.js";
import type { AppState } from "./types.js";
import { createEditorSlice } from "./editor-slice.js";
import { createFileSlice } from "./file-slice.js";
import { createGitSlice } from "./git-slice.js";
import { createUiSlice } from "./ui-slice.js";
import { createBrowserSlice } from "./browser-slice.js";
import { createUsageSlice } from "./usage-slice.js";

export type { AppState, DiffLayout } from "./types.js";
export { BROWSER_MIN_HEIGHT } from "./ui-slice.js";

export const useAppStore = create<AppState>()((...args) => ({
  ...createFileSlice(...args),
  ...createEditorSlice(...args),
  ...createGitSlice(...args),
  ...createUiSlice(...args),
  ...createBrowserSlice(...args),
  ...createUsageSlice(...args),
}));

/** True when the open file's buffer has unsaved edits. */
export const selectIsDirty = (s: AppState): boolean => isDirty(s.draft, s.file?.content ?? null);

/** Dirty state for one path. Only the file that is open in the editor can be dirty. */
export const selectIsDirtyFor =
  (path: string) =>
  (s: AppState): boolean =>
    s.file?.path === path && isDirty(s.draft, s.file.content);
