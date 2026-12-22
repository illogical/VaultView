import { type PointerEvent, useEffect, useRef, useState } from "react";
import { BROWSER_MIN_HEIGHT, useAppStore } from "../../store/index.js";
import { FileBrowserColumns } from "./FileBrowserColumns.js";

/** The panel never takes more than this share of the window. */
const MAX_SHARE = 0.75;

function clampHeight(height: number): number {
  return Math.min(Math.max(height, BROWSER_MIN_HEIGHT), Math.round(window.innerHeight * MAX_SHARE));
}

function dirname(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i);
}

interface FileBrowserPanelProps {
  /** The open file, if any: the browser starts in its folder and highlights it. */
  currentPath: string | null;
  onOpenFile: (path: string) => void;
}

/**
 * The file browser as a bottom panel (DevPlanner's layout), so the folder and
 * file columns get the window's full width and the page keeps its own. Drag
 * the top edge to resize it; double-click the edge or press Escape to close.
 * Open state and height persist across visits.
 */
export function FileBrowserPanel({ currentPath, onOpenFile }: FileBrowserPanelProps) {
  const open = useAppStore((s) => s.browserOpen);
  const storedHeight = useAppStore((s) => s.browserHeight);
  const setHeight = useAppStore((s) => s.setBrowserHeight);
  const setOpen = useAppStore((s) => s.setBrowserOpen);
  const browserFolder = useAppStore((s) => s.browserFolder);
  const setBrowserFolder = useAppStore((s) => s.setBrowserFolder);

  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const drag = useRef<{ startY: number; startHeight: number } | null>(null);
  // Re-clamp when the window shrinks below the stored height.
  const [, setViewport] = useState(0);

  useEffect(() => {
    const onResize = () => setViewport(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const height = clampHeight(dragHeight ?? storedHeight);
  const folder = browserFolder ?? (currentPath ? dirname(currentPath) : "");

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, startHeight: height };
    setDragHeight(height);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setDragHeight(clampHeight(drag.current.startHeight + drag.current.startY - e.clientY));
  };
  const endDrag = () => {
    if (!drag.current) return;
    drag.current = null;
    if (dragHeight !== null) setHeight(dragHeight);
    setDragHeight(null);
  };

  return (
    <section
      aria-label="File browser"
      aria-hidden={!open}
      inert={!open}
      style={{ height: open ? height : 0 }}
      className={`relative shrink-0 overflow-hidden border-gray-750 bg-bg-app ${open ? "border-t" : ""} ${
        dragHeight === null ? "transition-[height] duration-200 ease-in-out" : ""
      }`}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize file browser"
        title="Drag to resize · double-click to close"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => setOpen(false)}
        className="absolute inset-x-0 top-0 z-10 h-1.5 cursor-row-resize hover:bg-link/40 active:bg-link/60"
      />
      <div className="flex h-full flex-col" style={{ height }}>
        <div className="flex items-center justify-between border-b border-gray-750 px-4 py-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">Vault files</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="rounded px-2 py-0.5 text-xs text-gray-400 hover:bg-gray-850 hover:text-gray-200"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close file browser"
              className="rounded px-2 py-0.5 text-xs text-gray-400 hover:bg-gray-850 hover:text-gray-200"
            >
              Close
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1">
          {open && (
            <FileBrowserColumns
              folder={folder}
              onFolderChange={setBrowserFolder}
              selectedPath={currentPath}
              onOpenFile={onOpenFile}
              reloadKey={reloadKey}
            />
          )}
        </div>
      </div>
    </section>
  );
}
