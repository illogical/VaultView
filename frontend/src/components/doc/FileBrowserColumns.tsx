import { useEffect, useMemo, useState } from "react";
import type { TreeNode } from "../../lib/types.js";
import { api, messageOf } from "../../lib/api.js";
import { useAppStore } from "../../store/index.js";
import { FolderColumn } from "./FolderColumn.js";
import { FileColumn } from "./FileColumn.js";
import { FileBreadcrumb } from "./FileBreadcrumb.js";

function findChildren(tree: TreeNode[], segments: string[]): TreeNode[] {
  let level = tree;
  for (const segment of segments) {
    const folder = level.find((n) => n.type === "folder" && n.name === segment);
    level = folder?.children ?? [];
  }
  return level;
}

interface FileBrowserColumnsProps {
  onOpenFile: (path: string) => void;
}

/**
 * Folder → file columns. The tree is fetched each time the browser opens.
 * Dots use the newest known state: a store entry (from a save or git action)
 * beats the tree's annotation.
 */
export function FileBrowserColumns({ onOpenFile }: FileBrowserColumnsProps) {
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [segments, setSegments] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const statusByPath = useAppStore((s) => s.statusByPath);

  useEffect(() => {
    api
      .getTree()
      .then(setTree)
      .catch((err: unknown) => setError(messageOf(err)));
  }, []);

  const currentNodes = useMemo(() => findChildren(tree, segments), [tree, segments]);
  const folders = currentNodes.filter((n) => n.type === "folder");
  const files = currentNodes
    .filter((n) => n.type === "file")
    .map((n) => ({ ...n, gitStatus: statusByPath[n.path] ?? n.gitStatus ?? "clean" }));

  return (
    <div className="flex h-full flex-col">
      <FileBreadcrumb segments={segments} onNavigate={(depth) => setSegments((prev) => prev.slice(0, depth))} />
      {error && <div className="px-4 py-2 text-sm text-red-400">{error}</div>}
      <div className="flex min-h-0 flex-1">
        <FolderColumn folders={folders} onOpen={(folder) => setSegments((prev) => [...prev, folder.name])} />
        <FileColumn files={files} selectedPath={null} onSelect={(file) => onOpenFile(file.path)} />
      </div>
    </div>
  );
}
