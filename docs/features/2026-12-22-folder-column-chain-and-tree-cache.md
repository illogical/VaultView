---
type: implementation-plan
title: "VaultView: folder column chain, cached tree, subtle loading states"
description: "Replace the one-level folder column with a column chain that keeps the vault root open, cache the tree across panel opens and reloads, and replace the 'Loading…' text with a skeleton and an indeterminate bar."
tags: [Plan, Software, UI]
status: done
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView: folder column chain, cached tree, subtle loading states

## Objective

From Matt's review of the bottom file browser (2026-12-22):

1. **The browser wastes space and hides the path.**
   - It shows one folder level at a time.
   - Three levels deep, the folder column holds only "↰ Up" and "No subfolders", and the top-level categories (`00-Inbox` … `99-Archive`) are gone.
   - Wanted: the vault root always open, with each level of the selected path in its own column to the right.
   - It should use extra width well, and degrade well when width runs out.
2. **"Loading…" on every panel open.** The tree lived in component state, and the panel unmounts its columns when it closes. So every open fetched the tree again and showed the loading text.
3. **A plain-text loading state.** Wanted: something subtle and animated.

DevPlanner's breadcrumb is in its bottom bar, which VaultView already copies. Its browser uses a collapsible tree rather than columns, so the column chain is new here.

## Decisions (Matt, 2026-12-22)

- When the chain is wider than the window: **rails, then scroll.**
  - Columns first shrink to a minimum.
  - Then middle ancestors collapse to slim vertical rails.
  - If even that doesn't fit, the row scrolls sideways with the root pinned.

## Vault shape (measured)

- Folder depth: 9 at the top level, 36 at level 2, 106 at level 3, 12 at levels 4–6.
- The longest folder name is 60 characters; the longest file name, 87.

## Design

### Column chain

- **Columns, left to right:**
  - **Root.** The vault's top-level folders, always shown. Its header is "AgentVault".
  - **One column per path level that has subfolders.** Its header is that folder's name. Each column marks the next folder on the path with the accent border, the existing `border-accent bg-select` style.
  - **Files** of the current folder.
- **No filler.** A folder with no subfolders adds no column. "↰ Up" and "No subfolders" are gone: the breadcrumb and the columns replace them.
- **Folder rows** show their direct file count and a trailing chevron when they have subfolders, so it's visible which ones open another column.
- **Width.** A folder column sizes to its longest name, between 10rem and 18rem (estimated from character count, not measured). Longer names truncate, with the full name in the tooltip. The files column keeps at least 18rem, and its grid minimum is 18rem.
- **Overflow** (`planColumns` in `frontend/src/lib/column-layout.ts`, a pure function):
  1. Every column at its natural width, if it fits.
  2. Shrink columns toward 10rem, in proportion to how far each is above it.
  3. Collapse middle ancestors to 2rem rails, shallowest first, until it fits.
     - The root and the last folder column (closest to the files) never collapse.
     - A rail shows the selected folder's name vertically, with the full path in its tooltip.
     - Clicking a rail expands it until the next navigation.
  4. Still too wide: the row scrolls sideways, with the root column sticky on the left. A shadow on its right edge marks hidden content, and navigating scrolls the deepest column into view.
- **Width source.** The container width comes from a `ResizeObserver`.

### Breadcrumb row

- Chevron separators.
- The current folder in primary text; ancestors stay clickable.
- More than 4 levels: the middle collapses to "…", which opens a small menu of the hidden levels.
- One line, never wrapping.

### Cached tree, stale-while-revalidate

- **Store.** A new `browser-slice.ts` holds the tree, the status scan, errors and a `revalidating` flag.
- **Persistence.** The tree and scan persist in localStorage (`vaultview.browserCache.v1`, about 80 KB), so a page reload also shows them at once.
- **`loadBrowser({ force })`:**
  - Shows the cache immediately and revalidates in the background.
  - Concurrent calls share one request. That also covers StrictMode's double effect, so effects no longer need to abort.
  - Skips the request if the last one finished under 10 s ago, unless `force` is set.
- **When it revalidates:** panel open, Refresh (forced), and window refocus while the panel is open.
- **Change detection.** The new JSON is compared with the cached JSON, and state changes only if they differ. An unchanged vault causes no re-render.
- **Errors.** A failed revalidation with a cache present keeps the cache and shows a muted "Couldn't refresh". With no cache, the error shows as before.

### Loading visuals

- **No cache yet:** a skeleton shaped like the real layout (a column of bars, file rows with dot placeholders), with a slow shimmer.
  - It is `aria-hidden`, with a screen-reader-only "Loading vault files" and `aria-busy` on the region.
- **Revalidating:** a 2px indeterminate accent bar along the bottom of the panel header. It appears only after 300 ms, so quick refreshes never flash.
- **Git dots:** pending is a faint ring, and the real dot fades in.
- **Motion:**
  - New columns fade and slide in from the left (150 ms).
  - File rows fade in when they mount, so files that appear after a revalidation ease in.
  - All of it is off under `prefers-reduced-motion`.

## Steps

- [x] `column-layout.ts` (`planColumns`, `estimateColumnWidth`) and tests
- [x] `FolderChain`, a reworked `FolderColumn` (selected, width, counts, chevrons), rails, pinned scroll
- [x] `FileBreadcrumb`: chevrons, current segment, collapsed middle
- [x] `browser-slice.ts`: cache, persistence, revalidation, change detection; tests
- [x] Panel: Refresh → `loadBrowser({ force: true })`, indeterminate bar, "Couldn't refresh"
- [x] Skeleton, dot ring and fade, CSS keyframes, reduced motion
- [x] Static-render tests for the chain, rails and skeleton
- [x] DESIGN.md pattern, README, TASKS

## Verification

- `bun run test` and `bun run typecheck`.
- Playwright against the live instance:
  - The chain for `06-Weekly/digests/…` at 2484, 1400 and 900 px wide.
  - Close and reopen the panel with no skeleton.
  - Reload shows the cached tree.
  - Reduced motion.
- The vault is only read.

## Results

Done 2026-12-22. 327 tests pass (19 new), and `bun run typecheck` is clean.

Checked in Chromium against the live instance; the vault was only read.

| Path, width | Result |
|---|---|
| `06-Weekly/digests/2026-05-02_weekly`, 2484 / 1400 / 900 px | Root (06-Weekly marked) → 06-Weekly (digests) → digests (2026-05-02_weekly marked) → files. Fits with no rails |
| `10-Projects/hex/skills/obsidian-scribe/references/templates`, 1400 px | All 6 folder columns fit |
| same, 1000 px | `hex` and `skills` collapse to rails. Reopening one collapses the next middle one instead |
| same, 700 px | 4 rails, and the row scrolls 36 px with the root pinned |

- The skeleton shows only in a fresh browser profile. Close and reopen, and page reload, both show the cached tree with no skeleton.
- Breadcrumb at depth 6: `AgentVault › 10-Projects › … › references › templates`.
- Under reduced motion nothing animates. The progress bar's fade transition still ran at first, and is now `motion-reduce:transition-none`.

**Possible follow-ups** (not scheduled):
- Keyboard navigation across columns (arrow keys).
- Make the bottom bar's breadcrumb use the same chevron style.
