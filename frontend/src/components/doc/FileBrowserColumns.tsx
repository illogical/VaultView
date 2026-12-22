import { useEffect, useMemo, useState } from "react";
import type { TreeNode } from "../../lib/types.js";
import { api, messageOf } from "../../lib/api.js";
import { useAppStore } from "../../store/index.js";
import { FolderColumn } from "./FolderColumn.js";
import { FileColumn } from "./FileColumn.js";
import { FileBreadcrumb } from "./FileBreadcrumb.js";

function findChildren(tree: TreeNode[], segments: string[]): TreeNode[] | null {
  let level = tree;
  for (const segment of segments) {
    const folder = level.find((n) => n.type === "folder" && n.name === segment);
    if (!folder) return null;
    level = folder.children ?? [];
  }
  return level;
}

interface FileBrowserColumnsProps {
  /** The folder shown, as a vault path ("" is the root). */
  folder: string;
  onFolderChange: (folder: string) => void;
  /** The open file, highlighted when it's in this folder. */
  selectedPath: string | null;
  onOpenFile: (path: string) => void;
  /** Bump to fetch the tree again. */
  reloadKey?: number;
}

/**
 * Folder → file columns. The tree is fetched when the browser opens and on
 * reload. Dots use the newest known state: a store entry (from a save or git
 * action) beats the tree's annotation.
 */
export function FileBrowserColumns({ folder, onFolderChange, selectedPath, onOpenFile, reloadKey = 0 }: FileBrowserColumnsProps) {
  const [tree, setTree] = useState<TreeNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const statusByPath = useAppStore((s) => s.statusByPath);

  useEffect(() => {
    let active = true;
    api
      .getTree()
      .then((t) => {
        if (!active) return;
        setTree(t);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) setError(messageOf(err));
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const segments = useMemo(() => (folder ? folder.split("/") : []), [folder]);
  // A folder that no longer exists (renamed, or a stale saved choice) shows the root instead.
  const found = tree ? findChildren(tree, segments) : [];
  const currentNodes = found ?? tree ?? [];
  const shownSegments = found ? segments : [];
  const folders = currentNodes.filter((n) => n.type === "folder");
  const files = currentNodes
    .filter((n) => n.type === "file")
    .map((n) => ({ ...n, gitStatus: statusByPath[n.path] ?? n.gitStatus ?? "clean" }));

  return (
    <div className="flex h-full flex-col">
      <FileBreadcrumb segments={shownSegments} onNavigate={(depth) => onFolderChange(shownSegments.slice(0, depth).join("/"))} />
      {error && <div className="px-4 py-2 text-sm text-red-400">{error}</div>}
      <div className="flex min-h-0 flex-1">
        <FolderColumn
          folders={folders}
          onOpen={(f) => onFolderChange([...shownSegments, f.name].join("/"))}
          {...(shownSegments.length > 0 ? { onUp: () => onFolderChange(shownSegments.slice(0, -1).join("/")) } : {})}
        />
        <FileColumn files={files} selectedPath={selectedPath} onSelect={(file) => onOpenFile(file.path)} />
      </div>
    </div>
  );
}
