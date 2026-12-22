---
type: implementation-plan
title: "VaultView: keyboard shortcuts, starting with the file browser"
description: "Arrow-key navigation across the folder column chain and files with a visible focus ring, a small set of app-wide shortcuts in VS Code / Finder style, and a '?' shortcuts overlay."
tags: [Plan, Software, UI]
status: done
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView: keyboard shortcuts, starting with the file browser

## Objective

The bottom file browser (Phase 3i) can only be used with a mouse. Wanted (Matt, 2026-12-22):

1. **The browser works from the keyboard.** Arrow keys move within a column and across the chain, Enter opens a file, and a visible focus ring shows where you are.
2. **A small set of app-wide shortcuts** that follow VS Code and Finder conventions.
3. **A "?" overlay** that lists every shortcut.

Quick search (a fuzzy finder in the style of Raycast or VS Code's command palette) is **not part of this phase**. It has its own plan: `docs/features/2026-12-22-search-palette-and-usage-ranking.md` (Phase 3l). This phase keeps Ctrl/⌘+K and Ctrl/⌘+P free for it.

## Existing keys (unchanged)

| Keys | Where | Handler |
|---|---|---|
| Ctrl/⌘+S | Editor | `pages/EditorPage.tsx` |
| F7 / Shift+F7 | Diff, not while typing | `components/doc/DiffView.tsx` |
| Esc | Breadcrumb "…" menu, then the browser panel | `FileBreadcrumb.tsx` calls `preventDefault`; `FileBrowserPanel.tsx` skips events that are already `defaultPrevented` |
| Tab | Editor textarea: indents two spaces | `EditorPane.tsx` |
| Enter | Commit message: commits | `GitPanelView.tsx` |

None of these are rebound. The overlay lists them.

## Decisions (Matt, 2026-12-22)

- **Up/Down in a folder column open the folder at once**, as in Finder's column view. The tree is cached in the store, so this costs nothing.
- **Up/Down move within the focused pane, and Left/Right move between panes.** ← moves to the parent pane and → to the child pane. The files pane is a plain list.
- **Ctrl/⌘+B toggles the file browser.**
- **Quick open is deferred** to Phase 3l.
- **Built in two stages**, because another thread was changing the diff code in the same working tree:
  - **Stage A:** new files only. These are this plan and the pure modules with their unit tests.
  - **Stage B:** wiring into the components, after that thread's work is committed.

## Shortcuts

### App-wide

| Keys | Works while typing | Action |
|---|---|---|
| Ctrl/⌘+B | Yes | Toggle the file browser. Closed: open it and move focus in. Open with focus outside: move focus in. Open with focus inside: close it. |
| Alt/⌥+1 / 2 / 3 | Yes | Go to View / Editor / Diff for the open file. These are matched with `KeyboardEvent.code`, so Option on a Mac works even though it types `¡`. Ctrl+1–9 can't be used because Chrome keeps those keys for switching tabs. |
| ? | No | Show or hide the shortcuts overlay |
| Esc | — | Close the overlay, then the breadcrumb menu, then the panel. Focus goes back to where it was before the panel opened. |

### In the file browser

The column row has one Tab stop, using a roving tabindex. Tab moves out of the browser.

| Keys | In a folder column | In the files pane |
|---|---|---|
| ↑ / ↓ | Open the previous or next folder; focus stays in this column | Move focus to the previous or next file (nothing opens) |
| Home / End | Open the first or last folder | Focus the first or last file |
| → | Move to the child pane: its selected item, else its first item. From the deepest column, → goes to the files. Focus only. | — |
| ← | Move to the parent pane, on its selected folder. A rail expands when focus enters it. | Back to the deepest folder column |
| Enter | Open this folder: its deeper columns close | Open the file in the current page type; focus stays in the browser |

← and → never change what is open, so after ← you can press → → to return to where you were. Up/Down and Enter are what open things.

**The files pane changes order.** It is currently a grid that fills row by row, so ↓ would move sideways on screen. It becomes CSS columns that fill top to bottom, like an `ls` listing, so ↓ moves down on screen.

## Design

The key handling lives in pure modules, with no DOM and no React. That way the logic is covered by unit tests, and the components only apply what the modules return.

### `frontend/src/lib/browser-keys.ts`

- **The model.**
  - `BrowserPanes` holds `{ folders: FolderPane[]; files: ListPane }`.
  - Each pane has `paths` and `selected`, the index on the open path (-1 for none). A folder pane may also have `rail`.
  - A `Cursor` is `{ pane: number | "files"; index }`.
- **`browserKey(key, panes, cursor)`** returns a `BrowserAction` (`{ cursor, navigate?, open?, expandRail? }`), or null when the key isn't a browser key.
  - When a known key has nowhere to go, it returns the same cursor, so the component still calls `preventDefault` and the page doesn't scroll.
- **`cursorFor(panes, prev, prevPath)`** places the cursor again after the chain changes. It keeps the same path where it still exists, else the pane's selected item, else the nearest index. When the cursor's pane is gone, it moves to the deepest folder column.

### `frontend/src/lib/shortcuts.ts`

- **The `SHORTCUTS` table.** Each entry has `id`, `group`, `keys` (tokens such as `Mod`, `Alt`, `Shift`, `B`), `description`, an optional `command` and `whileTyping`.
  - Both the overlay and the Phase 3l palette's `>` commands are built from this table.
  - Entries for keys that are handled elsewhere (Ctrl+S, F7, the browser keys) have no `command`: they are there to be listed.
- **`matchShortcut(keyLike, { typing, mac })`** returns a `CommandId`, or null.
- **`formatKeys(keys, mac)`** turns key tokens into labels: ⌘ ⌥ ⇧ on a Mac, Ctrl Alt Shift elsewhere.
- **`isMacPlatform(platform)` and `isTypingTarget(el)`.** `isTypingTarget` matches `input`, `textarea`, `select` and `contenteditable`, the same check as `DiffView.tsx`. It is copied rather than shared, because the diff thread owns that file.

### Components (Stage B)

- **`FolderChain`, `FolderColumn`, `FileColumn`.**
  - Rows get `tabIndex` (0 only on the cursor row) and `data-pane`/`data-index`.
  - One `onKeyDown` on the chain row calls `browserKey`, then `onNavigate` / `onOpenFile` / `setExpanded` (rails), then focuses the new cursor row with `scrollIntoView({ block: "nearest", inline: "nearest" })`.
  - `FolderChain` owns the cursor, and receives the files as data rather than as a `ReactNode`.
- **The `focus-ring` utility** in `index.css`: a 1px `accent` outline at `outline-offset: -1px`, so the column's `overflow` doesn't clip it, shown on `:focus-visible` only.
- **`useAppShortcuts()`** in `components/layout/` puts one `window` keydown listener in `AppShell.tsx`.
  - Moving focus into the browser goes through a `browserFocusPending` flag in `ui-slice.ts`. The chain clears the flag once it has taken focus. If the tree is still loading, the request waits for the chain.
  - The panel (`#file-browser`) remembers where focus came from when it entered the panel, and gives focus back there when the panel closes with focus inside.
- **`ShortcutsOverlay.tsx`.**
  - A `role="dialog"` with `aria-modal`, grouped as App, File browser, Editor and Diff.
  - Its Esc listener runs on `window` in the capture phase and calls `preventDefault`, so the panel stays open.
  - A small "?" button in `BottomBar.tsx` also opens it.

## Tasks

Stage A (new files only):
- [x] This plan
- [x] `lib/browser-keys.ts` and its unit tests (2026-12-22)
- [x] `lib/shortcuts.ts` and its unit tests (2026-12-22)

Stage B (after the diff thread's work is committed):
- [x] Phase 3k in `docs/TASKS.md` (2026-12-22)
- [x] Roving focus and keys in `FolderChain` / `FolderColumn` / `FileColumn`; files in CSS columns
- [x] `focus-ring` utility
- [x] `useAppShortcuts` in `AppShell`, with focus handoff and return
- [x] `ShortcutsOverlay`, and a "?" button in the bottom bar
- [x] DOM tests (happy-dom) and e2e specs (Playwright, on the scratch vault)
- [x] README Shortcuts section; focus ring, file order and overlay in DESIGN.md. ARCHITECTURE.md doesn't list `lib/` modules, so it needs no change.

## Verification

- **Unit tests:**
  - `browser-keys.test.ts`: every key in each pane type, the edges, rails, ← then → → returning to the same place, and `cursorFor`;
  - `shortcuts.test.ts`: Mac and other platforms, typing suppression, Alt digits by `code`.
- **DOM tests** (happy-dom, `__tests__/support/dom.ts`): key sequences on the chain that check focus and the navigate/open calls, and the overlay opening and closing with Esc.
- **E2E** (`e2e/`):
  - Ctrl+B with the ring showing, and Ctrl+B again returning focus;
  - arrows across the chain;
  - Enter opening a file in the current page type;
  - rails and scrolling at 700 px;
  - Alt+1/2/3, and the Esc order;
  - Ctrl+S, F7 and editor Tab still working, and "?" typed in the editor inserting a "?".
- `bun run test` and `bun run typecheck`.

## Results

**Stage A (2026-12-22).**
- `lib/browser-keys.ts` and `lib/shortcuts.ts`, with 42 unit tests in `browser-keys.test.ts` and `shortcuts.test.ts`. They pass with `bun test <those files>`, and the frontend typecheck is clean.
- One rule changed while writing the tests. An earlier draft let → open a folder that was focused but not open. That broke "← then → → returns to the same place". → now only moves focus, like ←, so from the open folder's subfolder column it goes on to that folder's files.
- The full suite was not run, because the diff thread's work in the same tree was still in progress.

**Stage B (2026-12-22).**
- **Built:**
  - The browser keys in `FolderChain` (roving tabindex, `data-pane`/`data-index` rows, rails expanding when the cursor enters them, a column kept expanded while focus is in it);
  - files in CSS columns;
  - `focus-ring`;
  - `useAppShortcuts` (Ctrl/⌘+B, Alt/⌥+1/2/3, ?);
  - `ShortcutsOverlay` and the "?" button in the bottom bar;
  - key hints in the tooltips of the top nav and the Files button.
- **Two bugs found and fixed along the way:**
  - **Focus sometimes went to the old row.** In about 1 run in 3, a key pressed right after a navigation focused the row it came from. The cause: the pending-focus flag was a plain boolean. An effect left over from an earlier commit (the rail reset after a navigation) consumed it while the cursor was still the old one. The request now holds the exact cursor state it was made for, and only the render that carries that state acts on it. After the fix, the keyboard e2e spec passed 70 runs out of 70.
  - **Escape closed the whole panel while the breadcrumb "…" menu was open.** The panel's document listener is added before the menu's, so in the bubble phase it ran first. The menu's listener now runs in the capture phase.
- **Test tooling:**
  - `__tests__/support/dom.ts` gained `ensureDom()`. The module is evaluated only once, so a second DOM test file had no DOM after the first one released it (49 `document is not defined` failures in `diff-view.test.tsx`).
  - `__tests__/support/screen.ts` always queries the current `document.body`. Testing Library's own `screen` stays bound to the first document it saw.
  - Both DOM test files call `ensureDom()` in `beforeAll`.
- **Tests:**
  - 11 DOM tests (`browser-keyboard.test.tsx`) and 7 Playwright specs (`e2e/keyboard.spec.ts`).
  - `bun run test`: 590 pass. `bun run test:e2e`: 17 pass. `bun run typecheck` is clean.
- **Checked in Chromium against the Docker instance and the real vault (read-only):**
  - from a cold start, Ctrl+B focuses the open file once the first tree load finishes (about 1.9 s);
  - at 760 px, ← walks from a file six levels deep to the root, expanding each rail, and → → … comes back without changing the URL;
  - Escape closes the "…" menu, then the panel;
  - the overlay, then the panel;
  - the files fill top to bottom.
- **Not covered by e2e:** rails and the "…" menu. The scratch vault is only three levels deep. Both are covered by the unit tests and the manual check above.
