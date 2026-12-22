/**
 * Keyboard navigation for the file browser's column chain
 * (docs/features/2026-12-22-keyboard-shortcuts.md). Pure: the components
 * describe the panes, and this module says where the cursor goes and what to
 * open. Up/Down move within the focused pane; in a folder column they also
 * open that folder, as in Finder. Left/Right move between panes and only move
 * focus.
 */

/** One column: the paths it lists, and the index on the open path (-1: none). */
export interface ListPane {
  paths: readonly string[];
  selected: number;
}

export interface FolderPane extends ListPane {
  /** Collapsed to a rail (lib/column-layout.ts): it has to expand to take focus. */
  rail?: boolean;
}

/** The folder columns, root first, then the open folder's files. */
export interface BrowserPanes {
  folders: readonly FolderPane[];
  files: ListPane;
}

export type PaneId = number | "files";

export interface Cursor {
  pane: PaneId;
  index: number;
}

export interface BrowserAction {
  /** Where focus goes. */
  cursor: Cursor;
  /** A folder to open (its vault path). */
  navigate?: string;
  /** A file to open (its vault path). */
  open?: string;
  /** A rail, by folder-column index, that has to expand to show the cursor. */
  expandRail?: number;
}

export const BROWSER_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "Enter"] as const;
export type BrowserKey = (typeof BROWSER_KEYS)[number];

export function isBrowserKey(key: string): key is BrowserKey {
  return (BROWSER_KEYS as readonly string[]).includes(key);
}

function paneOf(panes: BrowserPanes, id: PaneId): ListPane | undefined {
  return id === "files" ? panes.files : panes.folders[id];
}

/** The path under the cursor, if the cursor is on an item. */
export function pathAt(panes: BrowserPanes, cursor: Cursor): string | undefined {
  return paneOf(panes, cursor.pane)?.paths[cursor.index];
}

/** The item focus lands on when entering a pane: its selected item, else the first. */
function entryIndex(pane: ListPane): number {
  return pane.selected >= 0 ? pane.selected : 0;
}

/** Moving into folder column `i`: focus only, and a rail expands. */
function enterFolderPane(panes: BrowserPanes, i: number): BrowserAction {
  const pane = panes.folders[i]!;
  const action: BrowserAction = { cursor: { pane: i, index: entryIndex(pane) } };
  if (pane.rail) action.expandRail = i;
  return action;
}

function clamp(index: number, length: number): number {
  return Math.min(Math.max(index, 0), Math.max(length - 1, 0));
}

/**
 * What `key` does with the cursor at `cursor`. Null when the key isn't a
 * browser key. A known key with nowhere to go returns the same cursor, so the
 * caller still prevents the default and the page doesn't scroll.
 */
export function browserKey(key: string, panes: BrowserPanes, cursor: Cursor): BrowserAction | null {
  if (!isBrowserKey(key)) return null;
  const stay: BrowserAction = { cursor };
  const pane = paneOf(panes, cursor.pane);
  if (!pane) return stay;
  const count = pane.paths.length;
  const last = panes.folders.length - 1;

  if (cursor.pane === "files") {
    switch (key) {
      case "ArrowUp":
      case "ArrowDown":
      case "Home":
      case "End": {
        if (count === 0) return stay;
        const index =
          key === "Home" ? 0 : key === "End" ? count - 1 : clamp(cursor.index + (key === "ArrowDown" ? 1 : -1), count);
        return { cursor: { pane: "files", index } };
      }
      case "Enter": {
        const path = pane.paths[cursor.index];
        return path === undefined ? stay : { cursor, open: path };
      }
      case "ArrowLeft":
        return last >= 0 ? enterFolderPane(panes, last) : stay;
      case "ArrowRight":
        return stay;
    }
  }

  const i = cursor.pane;
  switch (key) {
    case "ArrowUp":
    case "ArrowDown":
    case "Home":
    case "End": {
      if (count === 0) return stay;
      const index =
        key === "Home" ? 0 : key === "End" ? count - 1 : clamp(cursor.index + (key === "ArrowDown" ? 1 : -1), count);
      // Already on the open folder at an edge: nothing changes.
      if (index === cursor.index && index === pane.selected) return stay;
      return { cursor: { pane: i, index }, navigate: pane.paths[index]! };
    }
    case "Enter": {
      const path = pane.paths[cursor.index];
      return path === undefined ? stay : { cursor, navigate: path };
    }
    case "ArrowLeft":
      return i > 0 ? enterFolderPane(panes, i - 1) : stay;
    case "ArrowRight": {
      // Focus only, like ←: in the open folder's subfolder column (nothing open
      // there), → goes on to that folder's files. Up/Down or Enter open a folder.
      if (i < last) return enterFolderPane(panes, i + 1);
      if (panes.files.paths.length === 0) return stay;
      return { cursor: { pane: "files", index: entryIndex(panes.files) } };
    }
  }
}

/** Where focus starts when the browser takes it: the open file, else the open folder, else the root's first item. */
export function initialCursor(panes: BrowserPanes): Cursor {
  if (panes.files.selected >= 0) return { pane: "files", index: panes.files.selected };
  for (let i = panes.folders.length - 1; i >= 0; i--) {
    const selected = panes.folders[i]!.selected;
    if (selected >= 0) return { pane: i, index: selected };
  }
  return { pane: 0, index: 0 };
}

/**
 * The cursor again after the panes changed (a navigation, a tree refresh).
 * It stays in the same pane when that pane still exists, on the same path if
 * it is still there, else on the selected item, else at the nearest index.
 * When the pane is gone, or the files pane is empty, it moves to the deepest
 * folder column.
 */
export function cursorFor(panes: BrowserPanes, prev: Cursor | null, prevPath?: string): Cursor {
  if (!prev) return initialCursor(panes);
  const deepest = (): Cursor => {
    const last = panes.folders.length - 1;
    return last >= 0 ? { pane: last, index: entryIndex(panes.folders[last]!) } : { pane: 0, index: 0 };
  };

  const pane = paneOf(panes, prev.pane);
  if (!pane || pane.paths.length === 0) return prev.pane === "files" || !pane ? deepest() : { pane: prev.pane, index: 0 };

  const same = prevPath === undefined ? -1 : pane.paths.indexOf(prevPath);
  if (same >= 0) return { pane: prev.pane, index: same };
  if (pane.selected >= 0 && prev.pane !== "files") return { pane: prev.pane, index: pane.selected };
  return { pane: prev.pane, index: clamp(prev.index, pane.paths.length) };
}
