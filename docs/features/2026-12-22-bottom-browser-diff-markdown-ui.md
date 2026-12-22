---
type: implementation-plan
title: "VaultView UI pass: bottom file browser, JetBrains-style diff, markdown typography, Shiki code blocks"
description: "Move the file browser to a resizable bottom panel, replace the raw unified diff with a side-by-side JetBrains-style viewer, give the markdown preview a real heading scale, and highlight code blocks with Shiki."
tags: [Plan, Software, UI]
status: done
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView UI pass: bottom file browser, JetBrains-style diff, real markdown typography, Shiki code blocks

## Context

Feedback from using the running build:

1. **Layout.** The file browser takes width away from the document, so filenames truncate (`2026-04-17_openclaw-herm…`). DevPlanner (`C:\LocalDev\Projects\DevPlanner\frontend`) puts the browser in a **bottom panel** (`components/layout/BottomBar.tsx` + `components/doc/FileBrowserDrawer.tsx`, 40vh, toggled from a 40px bar that holds the breadcrumb and git status). That gives the columns the full width and leaves the preview and diff the whole width too. VaultView's working tree replaced the side browser with a full-height overlay drawer (`frontend/src/components/doc/FileBrowserDrawer.tsx`). That's better, but it still covers the page and isn't resizable.
2. **Diff.** `frontend/src/components/doc/DiffView.tsx` dumps colored unified-diff text into a `<pre>`. The user wants a side-by-side diff styled after JetBrains IDEs.
3. **Markdown typography.** Tailwind v4's preflight resets `h1–h6` to the body font size and weight, removes list bullets and margins, and so on. `frontend/src/index.css` puts back colors only, which is why the headers in the screenshot don't stand out and the lists have no bullets. Target: VS Code's markdown preview sizes and weights, keeping the current color tokens.
4. **Code blocks.** `MarkdownPreview.tsx` calls highlight.js, but **no theme CSS is imported anywhere**, so tokens get classes and no colors. Decision (user): switch to **Shiki** with VS Code's Dark+ theme. Languages: C#, TypeScript/TSX, JavaScript/JSX, Bash, PowerShell, Python, HTML, plus CSS, SCSS, JSON/JSONC, YAML, TOML/INI, XML, SQL, Dockerfile, diff, shell sessions, and Markdown.

The screenshot shows the older committed build ("Hide browser", Preview/Compare). This plan builds on the **current working tree** (View/Editor/Diff tabs, `AppShell`, zustand store), which isn't committed yet.

## Step 0: plan doc (done)

Before any code, write `docs/features/2026-12-22-bottom-browser-diff-markdown-ui.md` from this plan, using the Implementation Plan template structure.

## 1. Bottom file-browser panel (DevPlanner pattern, resizable)

- **New `components/layout/BottomBar.tsx`**: an always-visible 40px strip at the bottom of `AppShell`. It shows:
  - the current file's breadcrumb (clicking a folder opens the panel at that folder; clicking the filename goes to `/view`)
  - a centered chevron that toggles the panel
  - on the right, `GitStatusDot` with its label and a "Diff" quick link when `diffModesFor(state)` isn't empty

  Clicking empty space on the bar toggles the panel (as DevPlanner does).
- **Replace the overlay drawer**: rewrite `FileBrowserDrawer.tsx` as `FileBrowserPanel.tsx`, an in-flow panel between `<main>` and `BottomBar`:
  - **Drag to resize** from a handle on its top edge, using pointer events. Height is clamped to 160px–75vh, persisted in localStorage, and double-clicking the handle toggles the panel. This gives the "slide up and down" behavior; DevPlanner's panel is a fixed 40vh.
  - Height animates with a CSS transition. There's no framer-motion, so no new dependency.
  - Escape closes it. The panel stays open after you pick a file, and the current file is highlighted.
  - It opens at the current file's folder.
- **`FileBrowserColumns.tsx` / `FileColumn.tsx`**: take `selectedPath` and an initial folder. Rows split vault filenames into a **title plus a small date stamp line**, like DevPlanner's `utils/filename.ts` `parseVaultFilename` (reimplemented, not copied, per DESIGN §4). Add the parser to `lib/` with a unit test.
- **Store (`store/ui-slice.ts`)**: replace `browserOpen` with `browserOpen` + `browserHeight` + `browserFolder`, persisted. The header's "Browse" button toggles the panel.
- **`AppShell.tsx`**: column order is header → (recent sidebar | main) → `FileBrowserPanel` → `BottomBar`. Remove the overlay. **`DocHeader.tsx`** drops the path text (the bar now shows it) and keeps the page actions and the Git panel toggle.
- **Preview width**: in `MarkdownPreview`, change the left-aligned `max-w-3xl` to a centered `max-w-[52rem] mx-auto px-8 py-8`.

## 2. JetBrains-style side-by-side diff

**Backend (small, REST-only):**
- `GitDiffQuery` gets an optional `context: "full"`. `getGitDiff` (`src/services/vault-git.service.ts`) passes `-U1000000` when it's set, so the unified diff carries the whole file and the client can rebuild both sides without another route. MCP `vault_git_diff` stays unchanged.
- Add a test next to the existing git-diff tests in `test/`, and update the `/api/vault/git/diff` row in `SPECIFICATION.md`.

**Frontend:**
- **`lib/diff-model.ts`** (pure and unit-tested): parses unified diff text into aligned rows `{ left?: {no, text}, right?: {no, text}, kind: "equal" | "added" | "deleted" | "modified" }`. Each run of `-` lines followed by `+` lines becomes one **modified block**: lines pair i↔i, and the leftover lines are filler on the other side. Blocks get indexes so the viewer can navigate between them. Word-level spans for paired lines come from `diffWordsWithSpace` in the `diff` (jsdiff) package, a new frontend dependency that DevPlanner already uses.
- **`components/doc/DiffView.tsx`** (rewrite), modeled on JetBrains' diff viewer:
  - **Two panes, one scroll container**: rows in a CSS grid `[lineNo | text] [gutter] [lineNo | text]`, so both sides always line up with no scroll-sync code. Headers read "HEAD" on the left and "Working tree" or "Index" on the right, monospace, `text-xs`, fixed row height.
  - **JetBrains (Darcula/New UI dark) palette**, added to `index.css` as `@theme` tokens:
    - inserted: `#294436` with a stronger word-level `#3d6b4f`
    - deleted: `#484a4a` gray with word-level `#5f6262`
    - modified: `#2b3d54` blue with word-level `#3f5f86`
    - filler rows: a faint diagonal hatch, where JetBrains would draw a thin line

    Deleted is **gray, not red**, as in JetBrains.
  - **Center gutter** (about 20px): a colored band per block that bridges both sides, in the spirit of JetBrains' connector polygons.
  - **Collapsed unchanged fragments**: runs of more than 8 equal lines fold to a "⋯ N unchanged lines" bar that expands on click, keeping 3 lines of context.
  - **Toolbar**: "N differences", ↑/↓ prev/next difference (also F7 / Shift+F7, as in JetBrains), a **Side-by-side / Unified** toggle (persisted in the ui-slice; unified view reuses the same row model), and a "Collapse unchanged" toggle.
  - Uses the full page width. The `max-w-4xl` cap goes.
- **`pages/DiffPage.tsx`**: requests `context=full` (via `api.getDiff(path, mode, { full: true })` in `lib/api.ts`) and renders the new view. The mode tabs and notices stay as they are.

## 3. Markdown typography (VS Code preview scale, existing colors)

Rename the `.markdown-preview` rules in `index.css` into a fuller prose block, still scoped to `.markdown-preview` so Tailwind's preflight stays off everywhere else:
- Body: 15px, line-height 1.7, paragraph margin 0 0 1em.
- **Headings at weight 600**, keeping the h1/h2/h3 color tokens:
  - h1 2em, with a bottom border
  - h2 1.5em, with a bottom border
  - h3 1.25em
  - h4 1.05em, `#e2e8f0`
  - h5 0.95em
  - h6 0.9em, gray

  Margin-top is 1.5em; the first child gets none.
- Lists: disc → circle → square for nested `ul`, decimal for `ol`, padding-left 1.75em, item spacing. GFM task-list checkboxes are aligned and have no bullet.
- `strong` 600 `#e8edf3`, `em` italic, links underlined with offset, blockquote italic gray with a green bar (the current token), `hr` thin rule, tables bordered with a sticky-looking header row in the h1 color, `img` capped at max-width 100%.
- Inline code: Fira/Cascadia stack, 0.875em, thin border, the `#ce9178` token.

## 4. Code blocks with Shiki

- **Dependency**: `shiki` replaces `highlight.js` in `frontend/package.json`. Run `bun install` and update `bun.lock`.
- **`lib/highlighter.ts`**: a singleton `createHighlighterCore` with `createJavaScriptRegexEngine` (no WASM) and the `dark-plus` theme. Grammars are lazy-loaded through `import("@shikijs/langs/<id>")` (Vite code-splits each one):
  - core set: csharp, typescript, tsx, javascript, jsx, bash, powershell, python, html
  - additions: css, scss, json, jsonc, yaml, toml, ini, xml, sql, docker, diff, shellsession, markdown

  It exports an alias map so tags like `cs`/`c#`, `ts`, `js`, `sh`/`zsh`/`shell`, `ps1`/`pwsh`/`ps`, `py`, `yml`, `dockerfile`, `console` resolve to those grammars. Unknown or missing languages render as plain escaped text: no auto-detection, matching VS Code.
- **`hooks/useHighlighter.ts`**: loads the core plus the languages a document's fences use, and returns the highlighter once it's ready (`null` until then).
- **`MarkdownPreview.tsx`**: the `marked` code renderer emits `<figure class="code-block">` holding a header row (language label, **Copy** button) and the Shiki output (`codeToHtml`, Dark+ colors, page-colored `#0d1117` background kept via the CSS override). While Shiki loads, the block renders as escaped plain text, then re-renders. A delegated click handler on the preview container wires the Copy button (`navigator.clipboard`, with "Copied" feedback). The editor's live preview gets all of this for free because it uses the same component.
- Remove the `highlight.js` imports. The `markdown.test.ts` / `git-panel.test.tsx` tests shouldn't depend on it. Check with grep.

## 5. Docs

- `docs/DESIGN.md`:
  - §3 changes "highlight.js" to Shiki (Dark+, JS regex engine, lazy grammars), with the reason
  - §1 adds the diff color tokens
  - §2 adds the heading scale
  - §4 notes the bottom panel and the JetBrains diff
- `docs/SPECIFICATION.md`: `context=full` on `/api/vault/git/diff`, and the `/diff` route description changes from "Unified diff" to side-by-side or unified.
- `docs/TASKS.md`: a new "Phase 3e — UI polish (bottom browser, diff viewer, typography, Shiki)" section, with each item ticked as it lands.
- `README.md`: refresh the UI description.

## Critical files

- Frontend (`frontend/src/`):
  - `components/layout/AppShell.tsx`
  - new `components/layout/BottomBar.tsx`
  - `components/doc/FileBrowserDrawer.tsx` → `FileBrowserPanel.tsx`
  - `components/doc/FileBrowserColumns.tsx`, `FileColumn.tsx`, `DocHeader.tsx`
  - `components/doc/DiffView.tsx`, `components/doc/MarkdownPreview.tsx`
  - `pages/DiffPage.tsx`
  - `store/ui-slice.ts`
  - `lib/api.ts`, new `lib/diff-model.ts`, new `lib/highlighter.ts`, new `lib/vault-filename.ts`, new `hooks/useHighlighter.ts`
  - `index.css`
- Backend: `src/services/vault-git.service.ts`, the `GitDiffQuery` schema, and `src/routes/vault-git.ts` (it already passes the parsed query through)

Reused as is: `diffModesFor` and `DIFF_MODE_LABEL` (`lib/git-rules.ts`), `GitStatusDot`, `GitPanel`, `Notice`, `stripFrontmatter` (`lib/markdown.ts`), `useRoutePath`/`useDocumentTitle` (`hooks/doc-hooks.ts`).

## Verification

1. **Unit tests** (`bun run test`, frontend `__tests__/`):
   - `diff-model.test.ts`: pure add, pure delete, a modified block with unequal lengths, multiple hunks, the "\ No newline at end of file" marker, word spans
   - `vault-filename.test.ts`
   - highlighter alias resolution
   - a backend test for `context=full` (it returns the whole file as context)
2. Run `bun run typecheck` and `bun run build`. Check in the Vite output that the Shiki grammars come out as separate chunks.
3. **Manual run** (the `run` skill / `bun run dev`) against a scratch copy of the vault, never the real one:
   - **Bottom panel**: it opens, drag-resizes, keeps its height after a reload, and full filenames are visible. Picking a file keeps the panel open; Escape closes it.
   - **Preview**: open a note with h1–h4, nested lists, a task list, a table, and fences in every listed language, including `tsx` with JSX, `cs`, `ps1`, `console`, and a markdown fence. Compare it side by side with VS Code's preview. Check that Copy works.
   - **Diff**: edit a scratch file (change words in one line, add lines, delete lines). Confirm the modified/inserted/deleted colors, the word-level highlights, aligned filler, collapsed unchanged regions, F7 navigation, the side-by-side/unified toggle, and the staged mode.
4. Take screenshots of the view, the diff (both modes) and the open bottom panel for the feature doc.

## Results (done 2026-12-22)

Built as planned. Differences and details worth knowing:

- **Bottom panel.** Picking a file keeps the panel open and keeps the current page type: picking from `/diff` opens that file's diff. The header's "Files" button toggles the panel too. A folder that no longer exists falls back to the vault root. The old overlay `FileBrowserDrawer.tsx` was removed.
- **File rows** show `date [time]  title` on one line in an `auto-fill` grid (min 24rem per column), so a wide window shows 3 columns of full titles. `DocHeader` shows the file's title and date; the bottom bar shows the full path and git state.
- **Diff model** (`lib/diff-model.ts`): pure functions `parseUnifiedDiff`, `toUnified` and `foldUnchanged`. Word-level segments are skipped for paired lines that share no text, since the block color already says they differ. Gaps between hunks (only when `context=full` isn't used) render as a non-expandable bar.
- **Diff view.** Rows are aligned in a single CSS-grid scroll container, so the panes need no scroll syncing. Long lines wrap instead of scrolling sideways, which suits prose. The first difference is scrolled into view on load.
- **Shiki.** It loads lazily: code blocks first render as escaped plain text, then get colors. While a newly typed fence's grammar loads, the editor's live preview keeps the previous highlighter, so blocks don't flash back to plain. Build output: core 125 kB, JS regex engine 69 kB, theme 9 kB, and each grammar its own chunk (csharp 99 kB, tsx 176 kB, typescript 181 kB, before gzip). The main bundle no longer carries highlight.js's full language set.
- **Verification.** All 296 tests pass (`bun run test`), including the new `diff-model`, `vault-filename` and `highlighter` tests and the `context=full` route tests. Headless Chromium ran against a scratch vault (template plus a showcase note, never the real vault). Measured heading sizes were h1 30px / h2 22.5px / h3 18.75px / h4 15.75px / h5 14.25px / h6 13.5px, all weight 600. Every fenced language was highlighted; only the untagged fence stayed plain. The panel drag-resized and its height persisted. The diff showed 4 differences in both layouts, F7 navigation worked, and there were no console errors.
