import type { TreeNode } from "../../lib/types.js";
import { parseVaultFilename } from "../../lib/vault-filename.js";
import { GitStatusDot } from "./GitStatusDot.js";

interface Props {
  files: TreeNode[];
  selectedPath: string | null;
  /** The row that is the chain's one Tab stop, if it is in the files. */
  cursorIndex?: number | null;
  onSelect: (file: TreeNode) => void;
}

/**
 * The files of the open folder, in as many columns as the bottom panel's width
 * allows. They fill top to bottom, then the next column, like an `ls` listing,
 * so ↓ moves down on screen (docs/features/2026-12-22-keyboard-shortcuts.md).
 * Each row shows the date stamp, then the title from the filename
 * (`parseVaultFilename`); the full name is in the tooltip. FolderChain handles
 * the keys.
 */
export function FileColumn({ files, selectedPath, cursorIndex = null, onSelect }: Props) {
  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
        Files{files.length > 0 && <span className="ml-1.5 font-mono font-normal normal-case text-gray-600">{files.length}</span>}
      </div>
      <ul className="columns-[18rem] gap-x-2 px-1 pb-2">
        {files.map((file, index) => {
          const { title, stamp } = parseVaultFilename(file.name);
          const selected = selectedPath === file.path;
          return (
            <li key={file.path} className="animate-row-in min-w-0 break-inside-avoid">
              <button
                type="button"
                onClick={() => onSelect(file)}
                title={file.name}
                aria-current={selected ? "page" : undefined}
                tabIndex={index === cursorIndex ? 0 : -1}
                data-pane="files"
                data-index={index}
                className={`focus-ring flex w-full min-w-0 items-center gap-2 rounded border-l-2 px-2 py-1 text-left text-sm hover:bg-gray-850 ${
                  selected ? "border-accent bg-select text-accent" : "border-transparent text-gray-300"
                }`}
              >
                {file.gitStatus ? (
                  <GitStatusDot status={file.gitStatus} />
                ) : (
                  // Git status not known yet: a faint ring the real dot replaces.
                  <span className="h-2 w-2 shrink-0 rounded-full border border-gray-700" aria-hidden="true" />
                )}
                {stamp && <span className="shrink-0 font-mono text-xs text-gray-500">{stamp}</span>}
                <span className="truncate">{title}</span>
              </button>
            </li>
          );
        })}
        {files.length === 0 && <li className="px-2 py-1 text-sm text-gray-600">No files here</li>}
      </ul>
    </div>
  );
}
