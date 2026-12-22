import type { DiffMode, GitStatus } from "./types.js";

// The git-state rules from SPECIFICATION.md §4.2 and plan §B5, as pure functions.
// The store checks them before it sends a request, and the panel uses them to
// decide what to show, so the two cannot disagree.

export const GIT_STATE_LABEL: Record<GitStatus, string> = {
  clean: "Clean",
  modified: "Modified",
  untracked: "Untracked",
  staged: "Staged",
  "staged-new": "Staged (new file)",
  "modified-staged": "Staged, with unstaged changes",
};

/** Stage works from any state; the UI offers it where there is something to stage. */
export function canStage(state: GitStatus): boolean {
  return state === "modified" || state === "untracked" || state === "modified-staged";
}

export function canUnstage(state: GitStatus): boolean {
  return state === "staged" || state === "staged-new" || state === "modified-staged";
}

/** Never offered for untracked files: they have no committed copy to restore from. */
export function canDiscard(state: GitStatus): boolean {
  return state === "modified" || state === "modified-staged";
}

/** Only when everything staged is the whole story. modified-staged is refused (DevPlanner doc 11). */
export function canCommit(state: GitStatus): boolean {
  return state === "staged" || state === "staged-new";
}

export function hasUnstagedWarning(state: GitStatus): boolean {
  return state === "modified-staged";
}

/** Diff tabs a file's state allows, in display order. */
export function diffModesFor(state: GitStatus): DiffMode[] {
  switch (state) {
    case "clean":
    case "modified":
      return ["working"];
    case "staged":
    case "staged-new":
      return ["staged"];
    case "modified-staged":
      return ["staged", "working"];
    case "untracked":
      return [];
  }
}

export const DIFF_MODE_LABEL: Record<DiffMode, string> = {
  working: "Working (HEAD → working tree)",
  staged: "Staged (HEAD → index)",
};

/** Only markdown is editable; the server refuses other files on save too (SPECIFICATION.md §5). */
export function isEditablePath(path: string): boolean {
  return path.toLowerCase().endsWith(".md");
}

export function basename(path: string): string {
  return path.split("/").pop() ?? path;
}
