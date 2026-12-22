import type { ReactNode } from "react";
import { basename } from "../../lib/git-rules.js";
import { parseVaultFilename } from "../../lib/vault-filename.js";

interface DocHeaderProps {
  path: string;
  gitOpen: boolean;
  onToggleGit: () => void;
  /** Page-specific actions (Edit / View links), placed before the Git toggle. */
  children?: ReactNode;
}

/**
 * The page's action row. It names the file by its title only: the full path
 * and the git state are in the bottom bar.
 */
export function DocHeader({ path, gitOpen, onToggleGit, children }: DocHeaderProps) {
  const { title, stamp } = parseVaultFilename(basename(path));
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-gray-750 px-4 py-2 text-sm">
      <span className="flex min-w-0 flex-1 items-baseline gap-2" title={path}>
        <span className="truncate text-gray-200">{title}</span>
        {stamp && <span className="shrink-0 font-mono text-xs text-gray-500">{stamp}</span>}
      </span>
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
