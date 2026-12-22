import type { GitStatus } from "../../lib/types.js";

const COLOR: Record<GitStatus, string> = {
  clean: "bg-emerald-500",
  modified: "bg-red-500",
  untracked: "bg-red-500",
  staged: "bg-blue-500",
  "staged-new": "bg-blue-500",
  "modified-staged": "bg-yellow-500",
};

const LABEL: Record<GitStatus, string> = {
  clean: "Clean",
  modified: "Modified",
  untracked: "Untracked",
  staged: "Staged",
  "staged-new": "Staged (new file)",
  "modified-staged": "Staged, with unstaged changes",
};

export function GitStatusDot({ status }: { status: GitStatus }) {
  return (
    <span className="inline-flex items-center gap-1" title={LABEL[status]}>
      <span className={`h-2 w-2 rounded-full ${COLOR[status]}`} aria-hidden="true" />
      <span className="sr-only">{LABEL[status]}</span>
    </span>
  );
}
