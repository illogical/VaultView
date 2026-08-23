import type { TreeNode } from "../../lib/types.js";
import { GitStatusDot } from "./GitStatusDot.js";

interface Props {
  files: TreeNode[];
  selectedPath: string | null;
  onSelect: (file: TreeNode) => void;
}

export function FileColumn({ files, selectedPath, onSelect }: Props) {
  return (
    <div className="w-64 shrink-0 overflow-y-auto border-r border-gray-750">
      <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Files</div>
      <ul>
        {files.map((file) => (
          <li key={file.path}>
            <button
              type="button"
              onClick={() => onSelect(file)}
              className={`flex w-full items-center gap-2 truncate px-3 py-1.5 text-left text-sm hover:bg-gray-850 ${
                selectedPath === file.path ? "bg-gray-850 text-link" : ""
              }`}
            >
              <GitStatusDot status={file.gitStatus ?? "clean"} />
              <span className="truncate">{file.name}</span>
            </button>
          </li>
        ))}
        {files.length === 0 && <li className="px-3 py-1.5 text-sm text-gray-600">No files</li>}
      </ul>
    </div>
  );
}
