import type { TreeNode } from "../../lib/types.js";

interface Props {
  folders: TreeNode[];
  onOpen: (folder: TreeNode) => void;
}

export function FolderColumn({ folders, onOpen }: Props) {
  return (
    <div className="w-56 shrink-0 overflow-y-auto border-r border-gray-750">
      <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Folders</div>
      <ul>
        {folders.map((folder) => (
          <li key={folder.path}>
            <button
              type="button"
              onClick={() => onOpen(folder)}
              className="w-full truncate px-3 py-1.5 text-left text-sm hover:bg-gray-850"
            >
              {folder.name}
            </button>
          </li>
        ))}
        {folders.length === 0 && <li className="px-3 py-1.5 text-sm text-gray-600">No subfolders</li>}
      </ul>
    </div>
  );
}
