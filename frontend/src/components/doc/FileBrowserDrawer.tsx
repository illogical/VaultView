import { useEffect } from "react";
import { FileBrowserColumns } from "./FileBrowserColumns.js";

interface FileBrowserDrawerProps {
  onClose: () => void;
  /** Called with a vault path when a file is picked. The caller navigates to it. */
  onOpenFile: (path: string) => void;
}

/** Slide-out browser (DESIGN.md §4): the folder and file columns over the page, closed with Escape or a click outside. */
export function FileBrowserDrawer({ onClose, onOpenFile }: FileBrowserDrawerProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex">
      <button type="button" aria-label="Close file browser" onClick={onClose} className="absolute inset-0 bg-black/50" />
      <aside
        role="dialog"
        aria-label="File browser"
        className="relative z-50 flex h-full w-[min(56rem,95vw)] flex-col border-r border-gray-750 bg-bg-app shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-gray-750 px-4 py-2">
          <span className="text-sm font-medium text-gray-300">Browse the vault</span>
          <button type="button" onClick={onClose} className="rounded px-2 py-0.5 text-sm text-gray-400 hover:bg-gray-850 hover:text-gray-200">
            Close
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <FileBrowserColumns onOpenFile={onOpenFile} />
        </div>
      </aside>
    </div>
  );
}
