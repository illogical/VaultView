import { useEffect, useRef } from "react";
import type { TreeNode } from "../../lib/types.js";

interface Props {
  /** This column's index in the chain, for keyboard navigation (`data-pane`). */
  pane: number;
  /** The row that is the chain's one Tab stop, if it is in this column. */
  cursorIndex: number | null;
  /** Header: "AgentVault" for the root, else the folder whose children these are. */
  label: string;
  folders: TreeNode[];
  /** The folder on the open path, marked with the accent border. */
  selectedName: string | undefined;
  width: number;
  /** Pinned to the left while the chain scrolls sideways (the root column). */
  pinned?: boolean;
  className?: string;
  onOpen: (folder: TreeNode) => void;
}

/** One column of the folder chain (FolderChain), which handles its keys. */
export function FolderColumn({ pane, cursorIndex, label, folders, selectedName, width, pinned = false, className = "", onOpen }: Props) {
  const selectedRef = useRef<HTMLButtonElement>(null);

  // A long column keeps its selected folder in view.
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedName]);

  return (
    <div
      style={{ width }}
      className={`flex shrink-0 flex-col border-r border-line bg-bg-app ${
        pinned ? "sticky left-0 z-10 shadow-[6px_0_10px_-6px_rgba(0,0,0,0.6)]" : ""
      } ${className}`}
    >
      <div className="truncate px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500" title={label}>
        {label}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto pb-2">
        {folders.map((folder, index) => {
          const selected = folder.name === selectedName;
          const children = folder.children ?? [];
          const fileCount = children.filter((n) => n.type === "file").length;
          const hasSubfolders = children.some((n) => n.type === "folder");
          return (
            <li key={folder.path}>
              <button
                ref={selected ? selectedRef : undefined}
                type="button"
                onClick={() => onOpen(folder)}
                title={folder.name}
                aria-current={selected ? "true" : undefined}
                tabIndex={index === cursorIndex ? 0 : -1}
                data-pane={pane}
                data-index={index}
                className={`focus-ring flex w-full min-w-0 items-center gap-2 border-l-2 py-1 pl-2.5 pr-2 text-left text-sm transition-colors duration-100 ${
                  selected ? "border-accent bg-select text-accent" : "border-transparent text-gray-300 hover:bg-gray-850"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                {fileCount > 0 && (
                  <span className="shrink-0 font-mono text-[10px] text-gray-500" aria-label={`${fileCount} files`}>
                    {fileCount}
                  </span>
                )}
                <span className={`w-2 shrink-0 text-gray-600 ${hasSubfolders ? "" : "invisible"}`} aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface RailProps {
  /** The folder selected in the collapsed column: shown, so the path still reads left to right. */
  name: string;
  /** The folder whose subfolders the column lists. */
  parent: string;
  /** Its full vault path, for the tooltip. */
  path: string;
  onExpand: () => void;
}

/** A collapsed middle column: the selected folder's name, vertically. Click to expand it again. */
export function FolderRail({ name, parent, path, onExpand }: RailProps) {
  return (
    <button
      type="button"
      onClick={onExpand}
      // Not a Tab stop of its own: ← into it expands it (FolderChain).
      tabIndex={-1}
      title={path}
      aria-label={`Show the ${parent} folders`}
      className="animate-column-in flex w-8 shrink-0 justify-center overflow-hidden border-r border-line bg-bg-app py-2 text-xs text-gray-400 transition-colors hover:bg-gray-850 hover:text-accent"
    >
      <span className="max-h-full overflow-hidden text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]">{name}</span>
    </button>
  );
}
