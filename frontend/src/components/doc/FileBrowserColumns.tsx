import { useEffect, useMemo } from "react";
import type { GitStatus, TreeNode } from "../../lib/types.js";
import { useAppStore } from "../../store/index.js";
import { BrowserSkeleton } from "./BrowserSkeleton.js";
import { FileBreadcrumb } from "./FileBreadcrumb.js";
import { FolderChain } from "./FolderChain.js";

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
 * a faint ring rather than a wrong "clean".
 */
export function resolveDotStatus(
  path: string,
  statusByPath: Record<string, GitStatus>,
  scan: Readonly<Record<string, GitStatus>> | null,
): GitStatus | undefined {
  return statusByPath[path] ?? scan?.[path] ?? (scan ? "clean" : undefined);
}

interface FileBrowserColumnsProps {
  /** The folder shown, as a vault path ("" is the root). */
  folder: string;
  onFolderChange: (folder: string) => void;
  /** The open file, highlighted when it's in this folder. */
  selectedPath: string | null;
  onOpenFile: (path: string) => void;
}

/**
 * The browser's body. The tree and git scan live in the store (browser-slice),
 * cached across panel opens and reloads: what is cached shows at once and is
 * revalidated in the background on open and on window focus
 * (docs/features/2026-12-22-folder-column-chain-and-tree-cache.md).
 */
export function FileBrowserColumns({ folder, onFolderChange, selectedPath, onOpenFile }: FileBrowserColumnsProps) {
  const tree = useAppStore((s) => s.browserTree);
  const scan = useAppStore((s) => s.browserScan);
  const error = useAppStore((s) => s.browserTreeError);
  const scanFailed = useAppStore((s) => s.browserScanFailed);
  const statusByPath = useAppStore((s) => s.statusByPath);
  const loadBrowser = useAppStore((s) => s.loadBrowser);
  const focusRequested = useAppStore((s) => s.browserFocusPending);
  const clearBrowserFocus = useAppStore((s) => s.clearBrowserFocus);

  useEffect(() => {
    void loadBrowser();
    const onFocus = () => void loadBrowser();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadBrowser]);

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
      focusRequested={focusRequested}
      onFocusTaken={clearBrowserFocus}
    />
  );
}

export interface FileBrowserColumnsViewProps {
  /** null while nothing is loaded or cached. */
  tree: TreeNode[] | null;
  error: string | null;
  /** The git status scan failed; the tree still works. */
  scanFailed: boolean;
  resolveStatus: (path: string) => GitStatus | undefined;
  folder: string;
  onFolderChange: (folder: string) => void;
  selectedPath: string | null;
  onOpenFile: (path: string) => void;
  /** Move focus into the chain (Ctrl/⌘+B), and say when it has. */
  focusRequested?: boolean;
  onFocusTaken?: () => void;
  /** Fixed row width for static rendering and tests. */
  containerWidth?: number;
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
  focusRequested = false,
  onFocusTaken,
  containerWidth,
}: FileBrowserColumnsViewProps) {
  const segments = useMemo(() => (folder ? folder.split("/") : []), [folder]);
  // A folder that no longer exists (renamed, or a stale saved choice) shows the root instead.
  const found = tree ? findChildren(tree, segments) : null;
  const shownSegments = useMemo(() => (found ? segments : []), [found, segments]);

  if (!tree) {
    return (
      <div className="flex h-full flex-col">
        <FileBreadcrumb segments={[]} onNavigate={() => undefined} />
        {error ? <div className="px-4 py-2 text-sm text-red-400">{error}</div> : <BrowserSkeleton />}
      </div>
    );
  }

  const currentNodes = found ?? tree;
  const files = currentNodes
    .filter((n) => n.type === "file")
    .map((n) => {
      const gitStatus = resolveStatus(n.path);
      return gitStatus ? { ...n, gitStatus } : n;
    });

  return (
    <div className="flex h-full flex-col">
      <FileBreadcrumb segments={shownSegments} onNavigate={(depth) => onFolderChange(shownSegments.slice(0, depth).join("/"))} />
      {scanFailed && <div className="px-4 py-1 text-xs text-gray-500">Git status unavailable</div>}
      <FolderChain
        tree={tree}
        segments={shownSegments}
        onNavigate={onFolderChange}
        {...(containerWidth !== undefined ? { containerWidth } : {})}
        files={files}
        selectedPath={selectedPath}
        onOpenFile={onOpenFile}
        focusRequested={focusRequested}
        {...(onFocusTaken ? { onFocusTaken } : {})}
      />
    </div>
  );
}
