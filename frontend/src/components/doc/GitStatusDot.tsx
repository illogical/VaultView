import type { GitStatus } from "../../lib/types.js";
import { GIT_STATE_LABEL } from "../../lib/git-rules.js";

const COLOR: Record<GitStatus, string> = {
  clean: "bg-emerald-500",
  modified: "bg-red-500",
  untracked: "bg-red-500",
  staged: "bg-blue-500",
  "staged-new": "bg-blue-500",
  "modified-staged": "bg-yellow-500",
};

// The dot is never the only signal: the label is read by screen readers and shown as the tooltip.
export function GitStatusDot({ status }: { status: GitStatus }) {
  return (
    <span className="inline-flex items-center gap-1" title={GIT_STATE_LABEL[status]}>
      <span className={`animate-dot-in h-2 w-2 shrink-0 rounded-full ${COLOR[status]}`} aria-hidden="true" />
      <span className="sr-only">{GIT_STATE_LABEL[status]}</span>
    </span>
  );
}
