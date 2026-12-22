import { type FocusEvent, type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type BrowserPanes, type Cursor, type PaneId, browserKey, cursorFor, pathAt } from "../../lib/browser-keys.js";
import { FILES_MIN, estimateColumnWidth, planColumns } from "../../lib/column-layout.js";
import type { TreeNode } from "../../lib/types.js";
import { FileColumn } from "./FileColumn.js";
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

interface CursorState {
  cursor: Cursor;
  path: string | undefined;
}

const prefersReducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** The pane and index a row carries in `data-pane` / `data-index`, if it is a chain row. */
function cursorOf(target: EventTarget | null): Cursor | null {
  const row = (target as HTMLElement | null)?.closest?.<HTMLElement>("[data-pane]");
  if (!row) return null;
  const pane = row.dataset["pane"]!;
  return { pane: pane === "files" ? "files" : Number(pane), index: Number(row.dataset["index"]) };
}

interface FolderChainProps {
  tree: TreeNode[];
  segments: readonly string[];
  onNavigate: (folderPath: string) => void;
  /** The open folder's files, shown after the folder columns. */
  files: TreeNode[];
  /** The open file, highlighted when it is one of `files`. */
  selectedPath: string | null;
  onOpenFile: (path: string) => void;
  /** Move focus into the chain (Ctrl/⌘+B); `onFocusTaken` is called once it has. */
  focusRequested?: boolean;
  onFocusTaken?: () => void;
  /** Fixed width for static rendering and tests; measured with a ResizeObserver otherwise. */
  containerWidth?: number;
}

/**
 * The browser's column row: root (always open) → each level of the open path
 * → files. When it doesn't fit, columns shrink, then middle ancestors become
 * rails, then the row scrolls with the root pinned (lib/column-layout.ts).
 *
 * The row is one Tab stop (a roving tabindex). The arrow keys, Home, End and
 * Enter move through it as lib/browser-keys.ts decides
 * (docs/features/2026-12-22-keyboard-shortcuts.md).
 */
export function FolderChain({
  tree,
  segments,
  onNavigate,
  files,
  selectedPath,
  onOpenFile,
  focusRequested = false,
  onFocusTaken,
  containerWidth,
}: FolderChainProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  // Where focus was last put, and the path under it: kept across navigations, re-placed by cursorFor.
  const [cursorState, setCursorState] = useState<CursorState | null>(null);
  // The cursor state a key or Ctrl/⌘+B asked to focus. Only the render that
  // carries that exact state acts on it: an effect left over from an earlier
  // commit (a rail reset, a tree refresh) must not focus a stale row.
  const pendingFocus = useRef<CursorState | null>(null);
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

  // A rail reopened by hand stays open only until the next navigation, except
  // the column focus is in: it must not fold up under the cursor.
  const cursorPaneRef = useRef<PaneId | null>(null);
  useEffect(() => {
    const pane = cursorPaneRef.current;
    setExpanded(typeof pane === "number" && pane > 0 ? new Set([pane]) : new Set());
  }, [pathKey]);

  const width = containerWidth ?? measured ?? Number.POSITIVE_INFINITY;
  const plan = planColumns(width, natural, expanded);

  const panes: BrowserPanes = {
    folders: columns.map((c, i) => ({
      paths: c.folders.map((f) => f.path),
      selected: c.folders.findIndex((f) => f.name === c.selectedName),
      rail: plan.rails[i] ?? false,
    })),
    files: { paths: files.map((f) => f.path), selected: files.findIndex((f) => f.path === selectedPath) },
  };
  const cursor = cursorFor(panes, cursorState?.cursor ?? null, cursorState?.path);
  cursorPaneRef.current = cursorState ? cursor.pane : null;

  /** Puts the cursor at `at` and focuses its row once the chain has re-rendered. */
  const focusAt = (at: Cursor) => {
    const next = { cursor: at, path: pathAt(panes, at) };
    pendingFocus.current = next;
    setCursorState(next);
  };

  // Ctrl/⌘+B asked for focus: the cursor as it is now.
  useEffect(() => {
    if (!focusRequested) return;
    focusAt(cursor);
    onFocusTaken?.();
    // Runs only when a request arrives; the cursor is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequested]);

  // Focus follows the cursor after a key (once the navigation has re-rendered the chain).
  // A cursor that lands in a rail expands it first.
  const cursorRail = typeof cursor.pane === "number" && plan.rails[cursor.pane] ? cursor.pane : null;
  const focusDue = pendingFocus.current !== null && pendingFocus.current === cursorState;
  useEffect(() => {
    if (focusDue && cursorRail !== null && !expanded.has(cursorRail)) {
      setExpanded((prev) => new Set(prev).add(cursorRail));
    }
  });
  useEffect(() => {
    if (!focusDue) return;
    const row = rowRef.current?.querySelector<HTMLElement>(`[data-pane="${cursor.pane}"][data-index="${cursor.index}"]`);
    if (!row) return; // a rail still expanding: try again on the next render
    pendingFocus.current = null;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest", inline: "nearest" });
  });

  // Keep the deepest column and the files in view when the row scrolls.
  useEffect(() => {
    const el = rowRef.current;
    if (!el || !plan.scroll) return;
    el.scrollTo({ left: el.scrollWidth, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [pathKey, plan.scroll]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    // Start from the row that has focus: a click or Tab may have put it somewhere new.
    const from = cursorOf(e.target) ?? cursor;
    const action = browserKey(e.key, panes, from);
    if (!action) return;
    e.preventDefault();
    if (action.expandRail !== undefined) {
      const rail = action.expandRail;
      setExpanded((prev) => new Set(prev).add(rail));
    }
    focusAt(action.cursor);
    if (action.navigate !== undefined) onNavigate(action.navigate);
    if (action.open !== undefined) onOpenFile(action.open);
  };

  // A click or Tab onto a row makes it the cursor, so the keys carry on from there.
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    const at = cursorOf(e.target);
    if (at && (at.pane !== cursor.pane || at.index !== cursor.index)) setCursorState({ cursor: at, path: pathAt(panes, at) });
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- delegates the keys of the rows inside it
    <div
      ref={rowRef}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className={`flex min-h-0 flex-1 ${plan.scroll ? "overflow-x-auto" : "overflow-hidden"}`}
    >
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
            pane={i}
            cursorIndex={cursor.pane === i ? cursor.index : null}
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
        <FileColumn
          files={files}
          selectedPath={selectedPath}
          cursorIndex={cursor.pane === "files" ? cursor.index : null}
          onSelect={(file) => onOpenFile(file.path)}
        />
      </div>
    </div>
  );
}
