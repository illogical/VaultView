import { useState } from "react";
import { FileBrowserColumns } from "./FileBrowserColumns.js";

export function FileBrowserDrawer() {
  const [open, setOpen] = useState(true);

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-gray-750 px-4 py-3">
        <h1 className="text-lg font-semibold text-heading-h1">VaultView</h1>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded bg-gray-850 px-3 py-1 text-sm hover:bg-gray-750"
        >
          {open ? "Hide browser" : "Show browser"}
        </button>
      </header>
      {open && (
        <div className="min-h-0 flex-1">
          <FileBrowserColumns />
        </div>
      )}
    </div>
  );
}
