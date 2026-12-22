import { Notice } from "./Notice.js";

interface StaleNoticeProps {
  onReload: () => void;
  onOverwrite: () => void;
}

/**
 * Shown after a 409 STALE save: the file changed on disk (Obsidian, a terminal)
 * since the editor loaded it. The editor keeps the draft. The user chooses
 * Reload (drop the draft) or Overwrite (save the draft over the disk version).
 */
export function StaleNotice({ onReload, onOverwrite }: StaleNoticeProps) {
  return (
    <Notice tone="warn" role="alert">
      <div className="space-y-2">
        <p>
          <strong>This file changed on disk</strong> since you opened it, so your save was not written.
          Your edits are still here.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onReload}
            className="rounded border border-gray-600 bg-gray-800 px-2.5 py-1 text-xs text-gray-200 hover:bg-gray-700 disabled:opacity-50"
          >
            Reload from disk
          </button>
          <button
            type="button"
            onClick={onOverwrite}
            className="rounded border border-yellow-700 bg-yellow-900/50 px-2.5 py-1 text-xs text-yellow-200 hover:bg-yellow-900 disabled:opacity-50"
          >
            Overwrite with my edits
          </button>
        </div>
      </div>
    </Notice>
  );
}
