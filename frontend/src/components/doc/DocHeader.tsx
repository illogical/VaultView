import type { ReactNode } from "react";
import type { GitStatus } from "../../lib/types.js";
import { GIT_STATE_LABEL } from "../../lib/git-rules.js";
import { GitStatusDot } from "./GitStatusDot.js";

interface DocHeaderProps {
  path: string;
  state: GitStatus | undefined;
  gitOpen: boolean;
  onToggleGit: () => void;
  /** Page-specific actions (Edit / View links), placed before the Git toggle. */
  children?: ReactNode;
}

export function DocHeader({ path, state, gitOpen, onToggleGit, children }: DocHeaderProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-gray-750 px-4 py-2 text-sm">
      <span className="min-w-0 flex-1 truncate font-mono text-gray-400" title={path}>
        {path}
      </span>
      {state !== undefined && (
        <span className="flex items-center gap-1.5 text-xs text-gray-400">
          <GitStatusDot status={state} />
          <span>{GIT_STATE_LABEL[state]}</span>
        </span>
      )}
      {children}
      <button
        type="button"
        onClick={onToggleGit}
        aria-expanded={gitOpen}
        className="rounded bg-gray-850 px-2 py-1 text-xs hover:bg-gray-750"
      >
        Git {gitOpen ? "▴" : "▾"}
      </button>
    </div>
  );
}
