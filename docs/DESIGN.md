# Design system

This document captures the visual identity for HomeBase-family projects. It began as **DevPlanner's dark theme** (source: `c:\LocalDev\Projects\DevPlanner\frontend\tailwind.config.ts` and `frontend\src\index.css`). Since 2026-12-22 VaultView's colors follow VS Code's Cobalt2 theme instead (§1); the typography, styling approach and component patterns below are unchanged. Future sibling projects should import these tokens (as a Tailwind theme extension or CSS variables) rather than redefining a palette from scratch.

## 1. Color tokens

**VaultView departs from DevPlanner's palette (Matt's preference, 2026-12-22).** It uses the navy-and-yellow palette of VS Code's **Cobalt2** theme, measured from a screenshot of Matt's editor (`docs/features/2026-12-22-cobalt2-color-theme.md`). The layout follows VS Code's: chrome (sidebars, bottom panel) is darker than the document area, and one yellow accent marks what is active or selected. The values below are in `frontend/src/index.css` `@theme`. DevPlanner's original near-black values are in git history, before that date, for sibling projects that want them.

### Backgrounds
| Token | Value | VS Code counterpart | Use |
|---|---|---|---|
| `bg-app` | `#15232d` | Sidebar, status bar | App background: recent sidebar, bottom file panel |
| `bg-editor` | `#193549` | Editor | Document area (`main`), editor textarea |
| `bg-titlebar` | `#122738` | Tab bar | Top header, bottom bar |
| `bg-base` | `#122738` | | Code block and diff background (Shiki's Dark+ `#1E1E1E` is replaced with it) |
| `select` | `#0d3a58` | Selected list row | Selected file, active tab |
| `line` | `#1e3d52` | | Borders between areas |
| `gray-850` / `gray-800` | `#1f4662` | Current-line highlight | Hover, raised surfaces (buttons) |
| `gray-750` | `#28597c` | | Button hover / pressed |

Tailwind's whole `gray-*` ramp is redefined in navy and blue-gray, so any `gray-*` utility follows the theme: `gray-200` `#e1efff` (primary text), `gray-400` `#aaaaaa` (secondary text), `gray-500` `#8a9cad` (labels), `gray-600` `#687c8f` (placeholders), `gray-900` `#122738`.

### Accent, text & links
| Token | Value | Use |
|---|---|---|
| `accent` | `#ffc600` | Brand name, active tab, selected file (text and left border), resize handle hover, focus border |
| `text-prose` | `#e1efff` | Body text |
| `link` | `#9effff` | Links and link-like actions (Edit, Diff, "show") |
| `link-hover` | `#e1ffff` | Link hover state |

### Markdown headings (rendered preview)
| Token | Value |
|---|---|
| `h1` | `#ffc600` (Cobalt2 yellow) |
| `h2` | `#ff9d00` (Cobalt2 orange) |
| `h3` | `#fb94ff` (Cobalt2 pink) |

Bold text is white.

### Code
| Token | Value | Use |
|---|---|---|
| `code-inline-text` | `#a5ff90` | Inline code text (Cobalt2's string green), and the "Copied" state |
| `code-inline-bg` | `rgba(0,0,0,0.35)` | Inline code background |

### Structure
| Token | Value | Use |
|---|---|---|
| `blockquote-border` | `#0088ff` | Blockquote left border (Cobalt2 blue) |

Scrollbars are thin and navy (`#2d5a7b` thumb), and `color-scheme: dark` keeps native controls dark.

### Diff viewer (after JetBrains' Darcula diff colors)
Deleted lines are **gray, not red**, as in JetBrains IDEs. Each kind has a row tint, a stronger word-level tint for the changed words of a paired line, and a mark color for the center band between the panes. Modified is lighter than Darcula's `#2b3d54`, which disappears on the navy background.

| Kind | Row | Word | Mark |
|---|---|---|---|
| Inserted (`diff-added`) | `#294436` | `#3d6b4f` | `#5a9e6f` |
| Deleted (`diff-deleted`) | `#3e4041` | `#5f6262` | `#8a8e90` |
| Modified (`diff-modified`) | `#274d72` | `#3a6fa3` | `#5b9ae0` |
| Line numbers (`diff-line-number`) | `#606671` | | |

Rows a side doesn't have are filler, drawn as a faint diagonal hatch (`.diff-filler`).

### Git status colors
| State | Tailwind class | Hex |
|---|---|---|
| Clean | `bg-emerald-500` | `#10b981` |
| Modified | `bg-red-500` | `#ef4444` |
| Untracked | `bg-red-500` | `#ef4444` |
| Staged | `bg-blue-500` | `#3b82f6` |

### Status/lane colors (reusable beyond Kanban lanes — e.g. document lifecycle status)
| Meaning | Hex |
|---|---|
| Upcoming / draft | `#6b7280` |
| In progress / active | `#3b82f6` |
| Complete / stable | `#22c55e` |
| Archive / deprecated | `#9ca3af` |

These map naturally onto AgentVault's OKF `status` values (`draft`/`stable`/`deprecated`) if VaultView wants a status badge on file listings.

## 2. Typography

- **UI font**: system stack — `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto`.
- **Monospace / code font**: `'Fira Code', 'Cascadia Code', 'JetBrains Mono', Consolas, monospace` (the Tailwind `--font-mono` token).
- **Markdown preview scale** (after VS Code's markdown preview; Tailwind's preflight strips the browser defaults, so `.markdown-preview` sets them): body 15px, line-height 1.7. Headings are weight 600: h1 2em and h2 1.5em, both with a bottom rule; h3 1.25em; h4 1.05em; h5 0.95em; h6 0.9em in gray. h1–h3 keep the colors in §1, and h4–h5 use `#e2e8f0`. Nested bullets go disc → circle → square. The column is centered and capped at 52rem.

## 3. Styling approach

- **Tailwind CSS v4.x**, utility-first. Use `@apply` for repeated patterns (scrollbars, focus rings, card hover) rather than hand-rolled CSS classes.
- A small `cn()` helper (thin `clsx` wrapper) for conditional class composition — same pattern as DevPlanner, no need for a heavier variant library (e.g. `class-variance-authority`) at this scale.
- **Deliberately no component library** (no MUI, shadcn/ui, Radix, etc.). Build components directly with Tailwind utilities. This keeps the bundle small and the look consistent with DevPlanner's hand-built components.
- **Syntax highlighting**: [Shiki](https://shiki.style) with VS Code's **Dark+** theme, chosen 2026-12-22 over highlight.js. It runs VS Code's own TextMate grammars, so code looks as it does in VS Code, and TSX/JSX are highlighted properly. Shiki uses the JavaScript regex engine (no WASM), and the core, theme and each grammar are lazy chunks. Supported: C#, TypeScript, TSX, JavaScript, JSX, Bash, PowerShell, Python, HTML, CSS, SCSS, JSON/JSONC, YAML, TOML, INI, XML, SQL, Dockerfile, diff, console sessions and Markdown, with common aliases (`cs`, `ps1`, `sh`, `yml`…; see `frontend/src/lib/highlighter.ts`). Unknown languages render as plain text, never guessed. Each code block has a header with the language and a Copy button.
- **Markdown rendering**: `marked` with a custom code renderer (`frontend/src/lib/render-markdown.ts`); the heading colors and scale are CSS.

## 4. Component patterns to replicate

These are proven UI patterns from DevPlanner's SourceManager worth reimplementing (not copy-pasting — DevPlanner is a separate private repo) in any project that browses/previews markdown:

- **Folder column chain** (VaultView, 2026-12-22; replaced the single folder column; `FolderChain.tsx`, `lib/column-layout.ts`):
  - **Columns.** The root column is always open. Then comes one column per level of the open path that has subfolders, then the files.
  - **Folder rows.** Each column marks the next folder on the path with the accent left border. Rows show the direct file count and a `›` when the folder has subfolders.
  - **Widths.** A column sizes to its longest name, between 10rem and 18rem, and longer names truncate with the full name in the tooltip. The files column keeps at least 18rem.
  - **When the row is too narrow:**
    1. Columns shrink toward 10rem.
    2. Then middle ancestors collapse to 2rem rails, shallowest first. A rail shows the selected folder's name vertically, and a click reopens it until the next navigation.
    3. Then the row scrolls sideways, with the root pinned (sticky, with a soft right shadow) and the deepest column scrolled into view.
    The root and the column beside the files never collapse.
  - **Breadcrumb.** One line, chevron separators, the current folder in primary text. Past 4 levels, the middle collapses into a "…" menu.
- **Loading and motion** (subtle, quick, off under `prefers-reduced-motion`):
  - **Cached content.** Show cached data at once, and revalidate in the background (stale-while-revalidate).
  - **First load, nothing cached:** a skeleton shaped like the real layout, with a slow 1.6 s shimmer (`.skeleton-bar`). Never plain "Loading…" text.
  - **Background refresh:** a 2px indeterminate accent bar along a header's bottom edge (`.indeterminate-bar`). It appears only after 300 ms, so quick refreshes never flash.
  - **A failed refresh while cached data shows:** a muted "Couldn't refresh". The red error is only for when nothing can be shown.
  - **Pending git status:** a faint ring, which the real dot replaces with a 200 ms fade.
  - **New content:** columns fade and slide in 6px (150 ms), and rows fade in (150 ms).
- **Bottom file-browser panel** (DevPlanner's layout): a panel above a bottom bar, so the folder and file columns get the full window width and the page keeps its own. The bar shows the open file's breadcrumb and git state, and a chevron slides the panel up or down. VaultView's panel can also be resized by dragging its top edge, and its open state and height persist. Files are listed in as many columns as fit, as date stamp plus title (`parseVaultFilename`). They fill top to bottom, then the next column, like an `ls` listing, so ↓ moves down on screen.
- **Keyboard navigation and focus** (VaultView, 2026-12-22; `docs/features/2026-12-22-keyboard-shortcuts.md`):
  - **Focus ring.** A 1px accent outline drawn just inside the element (`focus-ring` utility, `outline-offset: -1px`), so a column's `overflow` doesn't clip it. It shows on `:focus-visible` only, never on a mouse click.
  - **One Tab stop per composite widget.** The column chain uses a roving tabindex: only the cursor row has `tabIndex=0`. Rails are not Tab stops of their own; they expand when the cursor enters them.
  - **Movement.** Arrow keys move within a pane. Left and Right only move focus; Up/Down and Enter are what open things.
  - **Focus handoff.** A shortcut that opens a panel moves focus into it, and closing the panel gives focus back to where it came from.
  - **Escape, innermost first.** The overlay and the search palette listen on `window` in the capture phase, a menu on `document` in the capture phase, and the panel in the bubble phase. Each one skips an event that is already `defaultPrevented`. Inside the palette, Escape closes its actions menu first, then the palette.
  - **Shortcuts overlay.** A centered dialog on a 50% black backdrop, in two columns of groups. Keys are `kbd` chips (`gray-850` background, `line` border, mono). Labels use ⌘ ⌥ ⇧ on a Mac and words elsewhere. Close takes focus when it opens.
- **Search palette** (VaultView, 2026-12-22; `docs/features/2026-12-22-search-palette-and-usage-ranking.md`), after Raycast and VS Code's command palette:
  - A dialog near the top of the window (12 vh down), up to `max-w-4xl`, on the same 50% black backdrop as the overlay. The input owns the keyboard; results are a `listbox` driven by `aria-activedescendant`, so focus never leaves the input.
  - Results are grouped under small uppercase folder headers (top-level vault folder); `99-Archive` is always last at 60% opacity. Before typing: Frequent ("12×"), Recent ("2m") and Changed this week ("1d ago").
  - A row: file icon · date stamp (mono, `gray-500`) · title (`gray-200`, matched characters bold `accent`) · subfolder (`gray-600`, truncates first) · hint and git dot on the right. Only non-clean files get a dot. The selected row is `bg-select`.
  - A preview pane on the right (hidden below the `md` breakpoint): type, status chip and tag chips, path, "Opened N× in 30 days" with a 5-bar sparkline (`accent` bars, `gray-700` for empty weeks), last edited, git state, and the first 12 lines in mono.
  - Ctrl/⌘+K inside the palette opens a small actions menu in a strip above the footer (Open, Open in Editor, Reveal, Copy path, Reset ranking). There is no per-row button. A footer lists the keys.
- **File icons** (`lib/file-icons.ts`, `FileIcon.tsx`), after VS Code's Seti colors, 16 px: markdown a blue `#519aba` down arrow; `.ts` a blue "TS" (orange `#e37933` for `*.test.ts` / `*.spec.ts`); `.tsx`/`.jsx` a cyan `#61dafb` atom; `.json` a yellow `#cbcb41` `{}`; text, diff and unknown types gray `#6d8086` lines; `.gitignore` and friends a gray diamond. Decorative (`aria-hidden`): the row's text names the file.
- **Markdown preview pane**: custom heading colors, styled blockquotes, syntax-highlighted code blocks, readable line length (don't let prose stretch full-width on wide screens).
- **Git status dot**: small colored circle badge next to a filename, using the git status colors in §1.
- **Compare/diff view**, modeled on JetBrains IDEs: side-by-side panes with aligned rows, or a unified column. Inserted, deleted and modified blocks have their own colors, with word-level highlights inside modified lines. Inside a modified block, lines pair with the most similar line on the other side, and an inserted or dropped line gets filler. A center band joins each block across the panes. Unchanged runs fold to "N unchanged lines", and F7 / Shift+F7 step through the differences.

## 5. Accessibility

- Text colors meet WCAG AA (4.5:1) at normal size on the navy backgrounds (`#193549`, `#15232d`, `#122738`): primary text `#e1efff` 10.9:1 on `#193549`, secondary `#aaaaaa` 5.5:1, label gray `#8a9cad` 4.5:1, accent `#ffc600` 8.1:1, link `#9effff` 11:1. **Exception:** the placeholder gray `gray-600` `#687c8f` ("No files", path separators) is 3.0–3.7:1, below AA. It is kept for de-emphasized, non-essential text, as the old palette's `gray-600` was. Verify any new token combination rather than assuming.
- Status/git colors should never be the *only* signal — pair color with a label or icon shape (e.g. dot + tooltip text, not just a colored dot) so the UI remains usable for color-blind users.

## 6. Light mode

The palette above is dark-mode only. If a future project needs light mode, define a parallel token set rather than trying to auto-invert these values — none of the hex choices assume they'll be flipped.
