import type { TreeNode } from "../../lib/types.js";

interface Props {
  folders: TreeNode[];
  onOpen: (folder: TreeNode) => void;
  /** Goes to the parent folder; absent at the vault root. */
  onUp?: () => void;
}

export function FolderColumn({ folders, onOpen, onUp }: Props) {
  return (
    <div className="w-56 shrink-0 overflow-y-auto border-r border-gray-750">
      <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Folders</div>
      <ul>
        {onUp && (
          <li>
            <button type="button" onClick={onUp} className="w-full truncate px-3 py-1 text-left text-sm text-gray-500 hover:bg-gray-850 hover:text-gray-300">
              ↰ Up
            </button>
          </li>
        )}
        {folders.map((folder) => (
          <li key={folder.path}>
            <button
              type="button"
              onClick={() => onOpen(folder)}
              title={folder.name}
              className="w-full truncate px-3 py-1 text-left text-sm hover:bg-gray-850"
            >
              <span className="text-gray-500" aria-hidden="true">
                ▸{" "}
              </span>
              {folder.name}
            </button>
          </li>
        ))}
        {folders.length === 0 && <li className="px-3 py-1 text-sm text-gray-600">No subfolders</li>}
      </ul>
    </div>
  );
}
