import type { StateCreator } from "zustand";
import { api, messageOf } from "../lib/api.js";
import { canCommit, canDiscard, canStage, canUnstage, GIT_STATE_LABEL } from "../lib/git-rules.js";
import type { GitStatus } from "../lib/types.js";
import { isDirty } from "../lib/markdown.js";
import type { AppState, GitSlice } from "./types.js";

/**
 * Git actions. Each one checks the state rules (lib/git-rules.ts) before it
 * sends a request, so an illegal action is refused here as well as hidden in
 * the panel. The server enforces the same rules (SPECIFICATION.md §4.2).
 */
export const createGitSlice: StateCreator<AppState, [], [], GitSlice> = (set, get) => {
  /** Record a fresh state for one path. It also updates the open file's badge if it is that file. */
  const record = (path: string, state: GitStatus) =>
    set((s) => ({
      statusByPath: { ...s.statusByPath, [path]: state },
      file: s.file && s.file.path === path ? { ...s.file, gitStatus: state } : s.file,
    }));

  /** One git action at a time. A failure is shown in the panel, not thrown to the caller. */
  const run = async (action: () => Promise<void>) => {
    if (get().gitBusy) return;
    set({ gitBusy: true, gitError: null });
    try {
      await action();
    } catch (err) {
      set({ gitError: messageOf(err) });
    } finally {
      set({ gitBusy: false });
    }
  };

  /** The path's state, fetched first if it has never been seen. */
  const stateOf = async (path: string): Promise<GitStatus> => {
    const known = get().statusOf(path);
    if (known !== undefined) return known;
    await get().refreshStatus(path);
    return get().statusOf(path) ?? "clean";
  };

  return {
    statusByPath: {},
    gitBusy: false,
    gitError: null,
    commitMessage: "",
    lastCommit: null,

    statusOf: (path: string) => get().statusByPath[path],

    refreshStatus: async (path: string) => {
      record(path, await api.getStatus(path));
    },

    setCommitMessage: (message: string) => set({ commitMessage: message }),

    stage: (path: string) =>
      run(async () => {
        const state = await stateOf(path);
        if (!canStage(state)) throw new Error(`Cannot stage a file that is ${GIT_STATE_LABEL[state]}.`);
        record(path, (await api.stage(path)).state);
      }),

    unstage: (path: string) =>
      run(async () => {
        const state = await stateOf(path);
        if (!canUnstage(state)) throw new Error(`Nothing is staged for this file (${GIT_STATE_LABEL[state]}).`);
        record(path, (await api.unstage(path)).state);
      }),

    discard: (path: string) =>
      run(async () => {
        const state = await stateOf(path);
        if (!canDiscard(state)) {
          throw new Error(`Discard is only available for modified files (this file is ${GIT_STATE_LABEL[state]}).`);
        }
        const { file, draft } = get();
        if (file && file.path === path && isDirty(draft, file.content)) {
          throw new Error("Save or reload first: unsaved editor changes would overwrite the discard.");
        }
        record(path, (await api.discard(path)).state);
        // The working-tree file changed on disk, so show the restored content.
        if (get().file?.path === path) await get().loadFile(path);
      }),

    commit: (path: string) =>
      run(async () => {
        const message = get().commitMessage.trim();
        if (!message) throw new Error("Enter a commit message.");
        const state = await stateOf(path);
        if (!canCommit(state)) {
          throw new Error(
            state === "modified-staged"
              ? "Stage or discard the unstaged changes before committing."
              : `Nothing staged to commit (this file is ${GIT_STATE_LABEL[state]}).`,
          );
        }
        const result = await api.commit(path, message);
        record(path, result.state);
        set({ commitMessage: "", lastCommit: { path, commit: result.commit, message: result.message } });
      }),
  };
};
