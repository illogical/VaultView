import type { StateCreator } from "zustand";
import { ApiError, api, messageOf } from "../lib/api.js";
import type { AppState, FileSlice } from "./types.js";

// Each load gets a sequence number. A slow response for a file the user has
// already left is dropped, so it can't replace the file now on screen.
let loadSeq = 0;

export const createFileSlice: StateCreator<AppState, [], [], FileSlice> = (set, get) => ({
  file: null,
  loadState: "idle",
  loadError: null,

  loadFile: async (path: string) => {
    const seq = ++loadSeq;
    set({ loadState: "loading", loadError: null });
    try {
      const record = await api.getFile(path);
      if (seq !== loadSeq) return;
      set((s) => ({
        file: {
          path: record.path,
          frontmatter: record.frontmatter,
          mtimeMs: record.mtimeMs,
          content: record.content,
          gitStatus: record.gitStatus,
        },
        loadState: "ready",
        // Loading replaces the buffer. Callers that could lose edits confirm first.
        draft: record.content,
        saveState: "idle",
        saveError: null,
        warnings: [],
        staleMtimeMs: null,
        statusByPath: { ...s.statusByPath, [record.path]: record.gitStatus },
      }));
      get().addRecent(record.path);
    } catch (err) {
      if (seq !== loadSeq) return;
      set({ file: null, draft: null, loadState: "error", loadError: messageOf(err) });
      if (err instanceof ApiError && err.status === 404) get().removeRecent(path);
    }
  },
});
