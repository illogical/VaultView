import { useEffect, useMemo, useState } from "react";
import type { GitStatus, TreeNode } from "../../lib/types.js";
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

/**
 * A file's dot, newest known state first: a store entry (from a save or git
 * action), then the whole-vault scan, which lists only non-clean files, so a
 * path it doesn't list is clean. Undefined while the scan is still pending:
 * no dot rather than a wrong "clean".
 */
export function resolveDotStatus(
  path: string,
  statusByPath: Record<string, GitStatus>,
  scan: ReadonlyMap<string, GitStatus> | null,
): GitStatus | undefined {
  return statusByPath[path] ?? scan?.get(path) ?? (scan ? "clean" : undefined);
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
 * Folder → file columns. The tree comes first, without git status (in Docker
 * the status scan takes ~1.5 s), and the dots fill in when the scan returns
 * (docs/features/2026-12-22-fast-tree-and-hidden-entries.md).
 */
export function FileBrowserColumns({ folder, onFolderChange, selectedPath, onOpenFile, reloadKey = 0 }: FileBrowserColumnsProps) {
  const [tree, setTree] = useState<TreeNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<Map<string, GitStatus> | null>(null);
  const [scanFailed, setScanFailed] = useState(false);
  const statusByPath = useAppStore((s) => s.statusByPath);

  useEffect(() => {
    let active = true;
    // Aborting on cleanup matters in dev: StrictMode mounts effects twice, and
    // Chrome queues an identical GET behind one still in flight, so a dropped
    // request would delay the real one by a whole status scan.
    const controller = new AbortController();
    const { signal } = controller;
    api
      .getTree(undefined, { gitStatus: false, signal })
      .then((t) => {
        if (!active) return;
        setTree(t);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) setError(messageOf(err));
      });
    api
      .getAllStatuses({ signal })
      .then((entries) => {
        if (!active) return;
        setScan(new Map(entries.map((e) => [e.path, e.status])));
        setScanFailed(false);
      })
      .catch(() => {
        if (active) setScanFailed(true);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadKey]);

  return (
    <FileBrowserColumnsView
      tree={tree}
      error={error}
      scanFailed={scanFailed}
      resolveStatus={(path) => resolveDotStatus(path, statusByPath, scan)}
      folder={folder}
      onFolderChange={onFolderChange}
      selectedPath={selectedPath}
      onOpenFile={onOpenFile}
    />
  );
}

export interface FileBrowserColumnsViewProps {
  /** null while loading. */
  tree: TreeNode[] | null;
  error: string | null;
  /** The git status scan failed; the tree still works. */
  scanFailed: boolean;
  resolveStatus: (path: string) => GitStatus | undefined;
  folder: string;
  onFolderChange: (folder: string) => void;
  selectedPath: string | null;
  onOpenFile: (path: string) => void;
}

export function FileBrowserColumnsView({
  tree,
  error,
  scanFailed,
  resolveStatus,
  folder,
  onFolderChange,
  selectedPath,
  onOpenFile,
}: FileBrowserColumnsViewProps) {
  const segments = useMemo(() => (folder ? folder.split("/") : []), [folder]);

  if (!tree) {
    return (
      <div className="flex h-full flex-col">
        <FileBreadcrumb segments={[]} onNavigate={() => undefined} />
        {error ? (
          <div className="px-4 py-2 text-sm text-red-400">{error}</div>
        ) : (
          <p className="px-4 py-2 text-sm text-gray-500">Loading…</p>
        )}
      </div>
    );
  }

  // A folder that no longer exists (renamed, or a stale saved choice) shows the root instead.
  const found = findChildren(tree, segments);
  const currentNodes = found ?? tree;
  const shownSegments = found ? segments : [];
  const folders = currentNodes.filter((n) => n.type === "folder");
  const files = currentNodes
    .filter((n) => n.type === "file")
    .map((n) => {
      const gitStatus = resolveStatus(n.path);
      return gitStatus ? { ...n, gitStatus } : n;
    });

  return (
    <div className="flex h-full flex-col">
      <FileBreadcrumb segments={shownSegments} onNavigate={(depth) => onFolderChange(shownSegments.slice(0, depth).join("/"))} />
      {error && <div className="px-4 py-2 text-sm text-red-400">{error}</div>}
      {scanFailed && <div className="px-4 py-1 text-xs text-gray-500">Git status unavailable</div>}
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
