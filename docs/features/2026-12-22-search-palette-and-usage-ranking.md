---
type: implementation-plan
title: "VaultView: search palette and usage ranking"
description: "A Raycast / VS Code–style fuzzy palette on Ctrl/⌘+K (files only on Ctrl/⌘+P) with > commands, grouped results, a preview pane, and frecency ranking stored in bun:sqlite in VaultView's own data folder."
tags: [Plan, Software, UI]
status: done
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView: search palette and usage ranking (Phase 3l)

> Approved by Matt on 2026-12-22, which also approved the build below. Git was clean at the start. Check `git status` before each stage, and ask before committing.

## Context

Today you reach a file by walking the column chain or the 10-entry Recent list. With about 650 files, that is slow. Phase 3l adds one fast search box that also ranks by what Matt actually uses. Use counts only when it shows intent, and old use fades on its own. Files that agents just wrote also come up, without being counted as Matt's use. Ctrl/⌘+K and Ctrl/⌘+P were left unbound in 3k for this.

## Findings from the code (they shape the design)

- **No mtime in the tree.**
  - `TreeNode` (`src/services/vault-file.service.ts` `listTree`, `frontend/src/lib/types.ts`) has no mtime.
  - In the container, a stat costs about 2.3 ms per file (fast-tree plan), so a stat in the walk could add about 1.5 s to a 0.37 s route.
- **Only `.md` files are listed.**
  - `listTree` lists only `.md` files; code files are a separate proposed plan.
  - The icon module still covers TS, TSX and JSON, because git-status-only paths (Changed this week) can be any type, and code viewing is coming.
- **The preview needs no new route.** `GET /api/vault/file` already returns `frontmatter`, `body`, `gitStatus` and `mtimeMs`.
- **`bun:sqlite` breaks the build tooling as things stand.**
  - No Bun type package is installed, so `tsc` can't see `bun:sqlite`.
  - `test:node` (vitest on Node) can't load it at all.
  - `src/app.ts` is imported by `vault-routes.test.ts` and others, so the router must not import `bun:sqlite` statically.
- **Recent has no timestamps.** `recent` in `ui-slice.ts` is a localStorage list of 10 paths, and `loadFile` adds to it on every open. The palette's Recent section ("2m") therefore comes from usage data, not that list.

## Decisions (settling the open questions)

1. **DATA_DIR.**
   - Add `dataDir` to `ConfigService`. It defaults to `resolve(cwd, "data")` and is overridden by `DATA_DIR`.
   - `load()` refuses (throws at startup) a `dataDir` inside `vaultRoot`, so usage can never land in the vault.
   - `docker-compose.yml`:
     - sets `DATA_DIR: /data`;
     - adds a named volume `vaultview-data:/data`. It is not the bind mount, so it stays out of the repo even in dev.
   - Add `data/` to `.gitignore`, for host runs.
   - `e2e/serve.ts` uses a temp dir (`mkdtemp`, removed on stop).
2. **The preview uses the existing `GET /api/vault/file`.**
   - Fetched 150 ms after the selection settles.
   - Kept in an in-module LRU (about 30 entries, keyed by path + mtime), with stale responses dropped.
   - No new route.
3. **No frontmatter index now.** Tags and status come from that same file response, for the selected row only. An index is needed only if we later want to search by tag. It is deferred and listed under "Later".
4. **Mtime arrives in a second request and doesn't slow the tree.**
   - Stage A measures `statSync` in the container walk first.
   - If the stat adds ≤100 ms, `mtimeMs` goes on REST tree file nodes.
   - Otherwise, a new `GET /api/vault/mtimes` (a flat `{path: mtimeMs}` map) is fetched in parallel with the git scan, like the dots are today, and cached the same way (`browserMtimes`).
   - The MCP tree output is unchanged in both cases.
5. **Tie-breaking.** The fuzzy matcher puts each result in a **tier**: 0 the exact name, 1 a name prefix, 2 a contiguous match in the name, 3 a contiguous match in the path (a folder name), 4 a subsequence in the name, 5 a subsequence in the path. (Tier 3 was added during the manual check; see Results.) Results sort by:
   1. tier;
   2. rank = decayed usage score + modified boost;
   3. fuzzy score;
   4. path.

   Usage never lifts a result across tiers, but within a tier it decides before the fuzzy score does. ⚠ Confirm: the brief says usage "only breaks ties within a tier". If usage should rank after the fuzzy score instead, the only change is to swap steps 2 and 3.
6. **What the two keys do.**
   - **Ctrl/⌘+K:** files, plus up to 3 matching commands as a trailing "Commands" group.
   - **Ctrl/⌘+P:** files only.
   - In both, a leading `>` switches to commands only, as in VS Code.
   - **Inside the open palette, Ctrl/⌘+K opens the actions menu** for the selected row (the palette's capture listener runs first).
   - Both keys are `whileTyping`. `preventDefault` stops Chrome's print and omnibox defaults.
7. **Counting rules (all on the client; the server never records anything by itself).**
   - **A view counts:**
     - at once, when the file is opened from the palette or Recent (`navigate(url, { state: { via } })`);
     - otherwise, after 10 s on the same path.
   - **An edit counts** after a successful editor save.
   - **Each kind counts at most once per visit.** The server also merges a repeat of the same path and kind within 5 minutes, to guard against reloads.
   - **Agent writes never count.** `PUT /api/vault/file` and MCP never record usage.

## Ranking math (`frontend/src/lib/frecency.ts`, mirrored in the backend service)

- **Weights:** a view counts 1 and an edit 3.
- **Each event updates the score:** `score ← score·2^(−(now−scoreAt)/14d) + w`, then `scoreAt ← now`.
- **Reads decay the score to now.**
- **Modified boost:** `B·2^(−age/7d)`, with `B = 2` (about two fresh views), from the tree mtime.
- **The rank is the sum of the two.**
- **Tests use fixed clocks:** the halving at 14 d and 7 d, an edit equalling 3 views, and decay needing no trimming.

## Storage (`src/services/usage.service.ts`)

- **Lazy import.** `openUsageStore(dataDir)` uses `await import("bun:sqlite")`, so `createApp()` stays importable under Node and vitest. Under Node, the usage routes return 503 `{ error: "usage store needs Bun" }`.
- **Types.** A small `src/types/bun-sqlite.d.ts` declares only the subset used (`Database`, `query`, `run`, `exec`). No new dependency.
- **Opening the file.** It is `<dataDir>/usage.sqlite`, created on demand, with `PRAGMA journal_mode=WAL` and `synchronous=NORMAL`.
- **Schema:**
  - `usage(path TEXT PRIMARY KEY, score REAL, score_at INTEGER, views INTEGER, edits INTEGER, last_at INTEGER)`;
  - `events(id INTEGER PRIMARY KEY, path TEXT, kind TEXT, at INTEGER)`, with an index on `(path, at)`.
- **Pruning.** Events older than 90 days are pruned at startup and then daily. The `usage` table is never trimmed.
- **API:** `record(path, kind, now)` (one transaction, with the 5-minute merge), `list(now)`, `reset(path?)`.

## REST routes (`src/routes/usage.ts`, mounted at `/api/usage`; added to SPECIFICATION.md §4 as a new §4.5)

| Route | Body / query | Response |
|---|---|---|
| `POST /api/usage/events` | `{ path, kind: "view" \| "edit" }` (zod; path checked with `resolveVaultPath`, must exist) | `200 { path, score, lastAt }`, `400` bad body or traversal, `404` no such file |
| `GET /api/usage` | — | `{ now, files: [{ path, score (decayed to now), views, edits, lastAt, count30d, weeks: [n×5, oldest first] }] }` |
| `DELETE /api/usage?path=` | `path` optional | `{ reset: n }`. With no path, everything is reset (rows and events). |

## Frontend modules (pure, unit-tested)

- **`lib/fuzzy.ts`**: `fuzzyMatch(query, name, path) → { tier, score, nameRanges, pathRanges } | null`.
  - Subsequence matching, with bonuses for consecutive characters, word starts (after `/ - _ . space`, and camelCase) and matches in the name. Case-insensitive, with a small bonus for matching case.
  - Returns the matched ranges for highlighting.
  - DevPlanner's `utils/fuzzy.ts` is a reference only; nothing is copied.
- **`lib/frecency.ts`**: `decay`, `applyEvent`, `modifiedBoost`, `rankOf`.
- **`lib/file-icons.ts`**: `fileIconFor(name) → { kind, color, label? }`.
  - Markdown: a blue down arrow (#519aba).
  - `.ts`: a blue "TS"; `*.test.ts` / `*.spec.ts`: orange (#e37933).
  - `.tsx`: a cyan React atom (#61dafb).
  - `.json`: a yellow `{}` (#cbcb41).
  - `.diff`, `.txt`, `.log`: gray lines (#6d8086).
  - `.gitignore`, `.gitattributes`: a gray diamond (#6d8086).
  - Everything else falls back to the lines icon.
  - `components/doc/FileIcon.tsx` draws the inline SVGs.
- **`lib/palette-model.ts`**:
  - `flattenFiles(tree)`;
  - `searchFiles(query, files, usage, mtimes, now)`. Results are grouped by top-level folder; a group's order comes from its best member; `99-Archive` is always last with `dimmed: true`; root files go in a "Vault" group; at most 60 rows.
  - `emptyStateSections(...)`:
    - **Frequent**: the top 5 by decayed score, labeled "12×" (the view count);
    - **Recent**: the top 5 by `lastAt`, labeled "2m";
    - **Changed this week**: dirty in git, or mtime within 7 days, newest first, at most 5, with "1d ago".
  - `paletteCommands(query, ctx)` comes from `SHORTCUTS` entries that have a `command`, plus `refresh`, `resetAllRankings` and `revealInBrowser`.
  - `paletteKey(key, state)` handles ↑/↓ (wrapping, skipping section headers), Enter, Mod+Enter, Shift+Enter, Esc and Mod+K.
  - `relativeTime(ms, now)` gives "2m", "3h", "1d ago" and so on.
- **`lib/usage-intent.ts`**: a small state machine, `onVisit(path, via, now)`, `onTick(now)`, `onSave(path)`. It returns the events to send, so the 10-second and once-per-visit rules are tested without timers.
- **`lib/shortcuts.ts`**:
  - adds `CommandId`s `openPalette` (Mod+K) and `quickOpen` (Mod+P) to `SHORTCUTS` and `commandFor`;
  - the overlay gains a "Search palette" group (↑↓, Enter, Mod+Enter, Shift+Enter, Mod+K actions).
- **`parseVaultFilename`** (`lib/vault-filename.ts`) is reused for the date stamp and the title on each row.

## Wiring (Stage B, shared files)

- **`store/usage-slice.ts`**:
  - `usage` (a map), `loadUsage()` (on the first palette open, then at most every 60 s), `recordUsage(path, kind)` (updates the map at once with `applyEvent`, then POSTs; fire and forget) and `resetUsage(path?)`;
  - `paletteOpen`, `paletteMode` ("all" | "files").
  - Registered in `store/index.ts` and `store/types.ts`.
- **`browser-slice.ts`** gains the mtime map (or `mtimeMs` on the nodes), following decision 4.
- **`components/layout/SearchPalette.tsx`**:
  - a `role="dialog"`, `aria-modal`, with a combobox input and `listbox` results (`aria-activedescendant`);
  - row layout: icon · stamp · highlighted title · dimmed subfolder · git dot (`GitStatusDot`);
  - the preview pane on the right, hidden when the palette is narrower than about 720 px. It shows type, tags and status, the path, "Opened N× in 30 days" with an inline 5-bar SVG sparkline, last edited, the git state, and the first 12 lines of the body;
  - the actions menu (Mod+K): Open, Open in Editor, Reveal in browser, Copy path, Reset ranking for this file.
  - **Esc:** the palette listens on `window` in the capture phase and calls `preventDefault`, as `ShortcutsOverlay.tsx` does. Esc closes the actions menu first, then the palette. Focus goes back to where it was before.
  - **The tree.** If `browserTree` is null, the palette calls `loadBrowser()` and shows a skeleton until it arrives.
- **Enter** opens the file in the current page type (the same rule as `AppShell` `onOpenFile`). **Mod+Enter** opens `/editor`, and **Shift+Enter** opens `openBrowserAt(folder)`. Each passes `state: { via: "palette" }`.
- **`useAppShortcuts.ts`** handles `openPalette` and `quickOpen` (and toggles the palette closed if it is already open in that mode). `AppShell.tsx` mounts `<SearchPalette />` and a `useUsageTracking(path)` hook that drives `usage-intent`. `RecentFilesSidebar` links pass `state: { via: "recent" }`.
- **`editor-slice.ts` `save`** calls `recordUsage(path, "edit")` after a successful save (the intent module dedupes).
- **`BottomBar.tsx`** gets a small "Search" hint button (⌘K / Ctrl+K) next to "?".

## Separate small fix (its own commit; trivial, so no fix doc)

At about 760 px, the BottomBar breadcrumb wraps onto two lines. The fix:
- `whitespace-nowrap overflow-hidden` on the breadcrumb `nav`;
- folder segments become `min-w-0` with `truncate`, the last folder shrinking first;
- the filename keeps `truncate`.

Checked in Chromium at 760 px and 1280 px.

## Stages and tasks (they become the Phase 3l checklist in docs/TASKS.md)

**Stage A (new files only):**
- [ ] this doc in `docs/features/`;
- [ ] the mtime measurement in the container (decision 4);
- [ ] `lib/fuzzy.ts`, `frecency.ts`, `file-icons.ts`, `palette-model.ts`, `usage-intent.ts` and their tests;
- [ ] `src/services/usage.service.ts`, `src/types/bun-sqlite.d.ts`, `src/routes/usage.ts`, `src/schemas/usage.schemas.ts` and their tests.

**Stage B (shared files):**
- [ ] config `dataDir` with the vault guard;
- [ ] compose volume, `.gitignore`, the e2e temp `DATA_DIR`;
- [ ] mount the router in `app.ts`;
- [ ] mtime (on tree nodes or the new route);
- [ ] the usage slice;
- [ ] the shortcuts table;
- [ ] `SearchPalette` and the preview;
- [ ] intent tracking;
- [ ] Recent `via` state;
- [ ] the BottomBar hint.

**Tests:** DOM tests and e2e specs.

**Docs:**
- [ ] SPECIFICATION §4.5 (and the tree's mtime field);
- [ ] ARCHITECTURE §3 (the data volume) and §5 (a local SQLite usage store, outside the vault, not in MCP);
- [ ] DESIGN §4 (the palette pattern, file icons, Esc order including the palette);
- [ ] README (shortcuts, DATA_DIR);
- [ ] TASKS ticked as items land.

**Then:** the BottomBar breadcrumb fix, as a separate commit.

## Verification

- **Unit tests** (bun test):
  - fuzzy: tiers, ranges, camelCase and word starts, file name over path, no match;
  - frecency: half-lives with a fixed clock;
  - palette-model: grouping, Archive last, the empty-state sections, the command filter, key handling;
  - usage-intent: 10 s dwell, immediate counting via palette and Recent, once per visit, arrowing never counts;
  - file icons.
- **Backend tests** use `createTestVault()` and a temp `DATA_DIR` SQLite file. They check:
  - WAL is on;
  - record, list and reset (one path, and all);
  - the 5-minute merge;
  - pruning after 90 days, with an injected clock;
  - 400 for a traversal and 404 for a missing file;
  - `dataDir` inside the vault is refused.

  The `bun:sqlite` tests use `describe.skipIf(typeof Bun === "undefined")`, so `test:node` stays green.
- **DOM tests** (happy-dom: `./support/dom.js` first, `ensureDom` / `releaseDom`, `./support/screen.js`):
  - the palette opens, filters and highlights;
  - ↑/↓, Enter, Mod+Enter, Shift+Enter;
  - Esc closes the actions menu, then the palette, and the browser panel stays open;
  - focus goes back where it was.
- **E2E** (`e2e/palette.spec.ts`, scratch vault, temp DATA_DIR):
  - Ctrl+K, typing, Enter keeps the page type;
  - Ctrl+P hides commands, and `>` lists them;
  - an open from the palette shows up under Frequent and Recent after reopening;
  - Reset all rankings clears them;
  - Esc order with the browser open;
  - Ctrl+K typed while in the editor still opens the palette, without inserting text.
- **Full runs:** `bun run test`, `bun run typecheck`, `bun run test:e2e` (all pass, with the counts recorded in Results).
- **Manual check in Chromium** against the Docker instance (http://127.0.0.1:17114) and the real vault, read-only:
  - palette open time and keystroke latency with about 650 files (target <16 ms per keystroke);
  - the preview, the sparkline, Archive dimmed and last;
  - the `usage.sqlite` file in the `vaultview-data` volume, and nothing in the vault (`git status` in AgentVault clean);
  - the breadcrumb at 760 px.

## Later

- A Recent/Frequent toggle in the sidebar, backed by `GET /api/usage`.
- A frontmatter/tag index, for `#tag` search.
- File icons in the browser's file column.
- Usage following renames.

## Results

**Built (2026-12-22), everything in the plan, plus two small extras.**

- **Mtime measurement (decision 4).** In the container, a `statSync` per file in the walk cost about 700 ms for 401 files (350 → 1050 ms). Parallel async stats after the walk cost about 90 ms. So `mtimeMs` went on the REST tree's file nodes (`withMtimes` in `src/routes/vault-files.ts`), and `GET /api/vault/mtimes` was not needed. `/api/vault/tree?gitStatus=false` went from about 0.37 s to 0.48 s.
- **Backend.**
  - `usage.service.ts`: WAL, `usage` and `events` tables, the 5-minute merge and the 90-day prune.
  - `/api/usage` routes.
  - `ConfigService.dataDir`: `DATA_DIR` inside the vault throws at startup, and the store refuses it too (503).
  - `bun:sqlite` is imported lazily, so vitest on Node still loads the app; the store tests skip there (14 pass, 11 skipped).
- **Frontend.**
  - The pure modules: `fuzzy`, `frecency`, `file-icons`, `palette-model`, `usage-intent`, and `vaultFilenameDisplay` (carries match highlights onto the parsed title and stamp).
  - `usage-slice`, `SearchPalette` (results, preview with an LRU cache, actions menu), `FileIcon`, `useUsageTracking`.
  - `runAppCommand`, shared by the keyboard listener and the `>` commands.
  - Recent `via` state, edit on save, and the BottomBar search button.
- **Extra 1: the tree shows before the git scan.** `browser-slice.ts` used to wait for both the tree (about 0.5 s) and the git scan (about 1.5 s). Now the tree is applied as soon as it arrives, so a cold-start palette has results after about 0.9 s instead of about 2 s. Ctrl+B on a cold start gets faster too.
- **Extra 2: a folder tier.** In the real vault, "archive" ranked names with scattered letters ("omARCHy … customIzation … dEvelopment") above files in `99-Archive/`. A contiguous path match is now tier 3, ahead of name subsequences (4) and path subsequences (5). By the plan's rule, the 99-Archive group still shows last.
- **BottomBar fix.** Names wrapped at their hyphens. The breadcrumb now stays on one line (`whitespace-nowrap`): folder segments truncate first, and the filename shrinks only after them. At 760 px and at 1280 px it is 16 px high, one line (it was 32 px at 760 px).
- **Tests.**
  - `bun run test`: 678 pass (was 590). New: `test/usage.test.ts`, `fuzzy`, `frecency`, `file-icons`, `usage-intent`, `palette-model`, `search-palette` (DOM), plus additions to `store`, `shortcuts`, `vault-filename` and `vault-routes`.
  - `bun run test:e2e`: 22 pass (was 17), with 5 in `e2e/palette.spec.ts`. Two runs in a row both passed.
  - `bun run typecheck` is clean.
- **Manual check in Chromium** against the Docker instance and the real vault (read only; AgentVault `git status` stayed clean):
  - the palette opens in about 50 ms;
  - a keystroke to the next frame takes 15–19 ms with about 400 files (the target was 16 ms per keystroke, so this is roughly on it: the figure includes waiting for the next frame);
  - preview, sparkline, tags and status chips work, and 99-Archive is dimmed and last;
  - Esc order: the actions menu, then the palette, then the panel;
  - Ctrl+K in the editor types nothing;
  - `usage.sqlite` is in the `vaultview-data` volume (`/data`).
- **Housekeeping.**
  - Before the container was recreated with `DATA_DIR`, the hot-reloaded backend wrote one view to `./data/usage.sqlite` in the repo (gitignored). It was deleted.
  - The one test view from the manual check was reset through `DELETE /api/usage?path=`.
- **Not done / later:** a Recent/Frequent toggle in the sidebar, a tag index, icons in the browser's file column, usage following renames. Weak tier-4 matches (letters scattered across a long name) are still listed after the better tiers, as VS Code does. If they feel noisy, a score cutoff is the next step.
