import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FILES_MIN, estimateColumnWidth, planColumns } from "../../lib/column-layout.js";
import type { TreeNode } from "../../lib/types.js";
import { FolderColumn, FolderRail } from "./FolderColumn.js";

export interface ChainColumn {
  /** Vault path of the folder whose subfolders this column lists ("" = root). */
  path: string;
  label: string;
  folders: TreeNode[];
  /** The next folder on the open path, if any. */
  selectedName: string | undefined;
}

/**
 * Root, then one column per level of `segments` that has subfolders. A folder
 * with none adds no column (no "No subfolders" filler). `segments` must exist
 * in `tree`; FileBrowserColumns falls back to the root otherwise.
 */
export function buildChain(tree: TreeNode[], segments: readonly string[], rootLabel = "AgentVault"): ChainColumn[] {
  const subfolders = (nodes: TreeNode[]) => nodes.filter((n) => n.type === "folder");
  const columns: ChainColumn[] = [{ path: "", label: rootLabel, folders: subfolders(tree), selectedName: segments[0] }];
  let level = tree;
  for (let i = 0; i < segments.length; i++) {
    const folder = level.find((n) => n.type === "folder" && n.name === segments[i]);
    if (!folder) break;
    level = folder.children ?? [];
    const folders = subfolders(level);
    if (folders.length > 0) {
      columns.push({ path: segments.slice(0, i + 1).join("/"), label: segments[i]!, folders, selectedName: segments[i + 1] });
    }
  }
  return columns;
}

const prefersReducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

interface FolderChainProps {
  tree: TreeNode[];
  segments: readonly string[];
  onNavigate: (folderPath: string) => void;
  /** The files column, placed after the folder columns. */
  files: ReactNode;
  /** Fixed width for static rendering and tests; measured with a ResizeObserver otherwise. */
  containerWidth?: number;
}

/**
 * The browser's column row: root (always open) → each level of the open path
 * → files. When it doesn't fit, columns shrink, then middle ancestors become
 * rails, then the row scrolls with the root pinned (lib/column-layout.ts).
 */
export function FolderChain({ tree, segments, onNavigate, files, containerWidth }: FolderChainProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const pathKey = segments.join("/");

  const columns = useMemo(() => buildChain(tree, segments), [tree, segments]);
  const natural = useMemo(() => columns.map((c) => estimateColumnWidth(c.folders.map((f) => f.name))), [columns]);

  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el || containerWidth !== undefined || typeof ResizeObserver === "undefined") return;
    setMeasured(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setMeasured(Math.round(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerWidth]);

  // A rail reopened by hand stays open only until the next navigation.
  useEffect(() => setExpanded(new Set()), [pathKey]);

  const width = containerWidth ?? measured ?? Number.POSITIVE_INFINITY;
  const plan = planColumns(width, natural, expanded);

  // Keep the deepest column and the files in view when the row scrolls.
  useEffect(() => {
    const el = rowRef.current;
    if (!el || !plan.scroll) return;
    el.scrollTo({ left: el.scrollWidth, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [pathKey, plan.scroll]);

  return (
    <div ref={rowRef} className={`flex min-h-0 flex-1 ${plan.scroll ? "overflow-x-auto" : "overflow-hidden"}`}>
      {columns.map((column, i) =>
        plan.rails[i] ? (
          <FolderRail
            key={column.path}
            name={column.selectedName ?? column.label}
            parent={column.label}
            path={[column.path, column.selectedName].filter(Boolean).join("/")}
            onExpand={() => setExpanded((prev) => new Set(prev).add(i))}
          />
        ) : (
          <FolderColumn
            key={column.path}
            label={column.label}
            folders={column.folders}
            selectedName={column.selectedName}
            width={plan.widths[i]!}
            pinned={i === 0 && plan.scroll}
            className={i === 0 ? "" : "animate-column-in"}
            onOpen={(folder) => onNavigate(folder.path)}
          />
        ),
      )}
      <div className="flex min-w-0 flex-1" style={plan.scroll ? { flex: "none", width: FILES_MIN } : { minWidth: FILES_MIN }}>
        {files}
      </div>
    </div>
  );
}
