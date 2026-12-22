import type { StateCreator } from "zustand";
import { ApiError, api, messageOf } from "../lib/api.js";
import { isEditablePath } from "../lib/git-rules.js";
import { isDirty } from "../lib/markdown.js";
import type { AppState, EditorSlice } from "./types.js";

export const createEditorSlice: StateCreator<AppState, [], [], EditorSlice> = (set, get) => ({
  draft: null,
  saveState: "idle",
  saveError: null,
  warnings: [],
  staleMtimeMs: null,

  setDraft: (text: string) => {
    if (get().file === null) return;
    set((s) => ({ draft: text, saveState: s.saveState === "saved" ? "idle" : s.saveState }));
  },

  revertDraft: () => {
    const file = get().file;
    set({ draft: file ? file.content : null, saveState: "idle", saveError: null, warnings: [] });
  },

  save: async (options) => {
    const { file, draft, saveState } = get();
    if (!file || draft === null || saveState === "saving") return false;
    if (!isEditablePath(file.path)) {
      set({ saveState: "error", saveError: "Only .md files can be saved from the editor." });
      return false;
    }
    // Ctrl+S on a clean buffer writes nothing: a no-op save would still move the file's mtime.
    // Overwrite is always sent, because after STALE the disk differs from what the editor has.
    if (!options?.overwrite && !isDirty(draft, file.content)) return true;

    const { path } = file;
    const content = draft;
    // Overwrite sends no expectedMtimeMs, so the write goes through even though the disk changed.
    const expectedMtimeMs = options?.overwrite ? undefined : file.mtimeMs;
    set({ saveState: "saving", saveError: null });

    try {
      const result = await api.saveRaw({
        path,
        content,
        ...(expectedMtimeMs !== undefined ? { expectedMtimeMs } : {}),
      });
      set((s) => ({
        file:
          s.file && s.file.path === path
            ? { ...s.file, content, mtimeMs: result.mtimeMs, gitStatus: result.gitStatus ?? s.file.gitStatus }
            : s.file,
        warnings: result.frontmatterWarnings,
        saveState: "saved",
        staleMtimeMs: null,
        statusByPath: result.gitStatus
          ? { ...s.statusByPath, [path]: result.gitStatus }
          : s.statusByPath,
      }));
      // A save from the editor is Matt's use: it counts as an edit (once per visit).
      get().noteSaved(path);
      // The save response carries the status. Refresh only if it was missing (git failed after the write).
      if (!result.gitStatus) await get().refreshStatus(path).catch(() => undefined);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.code === "STALE") {
        set({ saveState: "stale", staleMtimeMs: err.currentMtimeMs ?? null });
        return false;
      }
      set({ saveState: "error", saveError: messageOf(err) });
      return false;
    }
  },

  reloadFromDisk: async () => {
    const file = get().file;
    if (file) await get().loadFile(file.path);
  },
});
