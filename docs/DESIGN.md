# Design system

This document captures **DevPlanner's dark theme** as a standard visual identity for HomeBase-family projects. VaultView is the first project to reuse it deliberately; future sibling projects should import these tokens (as a Tailwind theme extension or CSS variables) rather than redefining a palette from scratch. Source of truth for the values below: `c:\LocalDev\Projects\DevPlanner\frontend\tailwind.config.ts` and `frontend\src\index.css`.

## 1. Color tokens

### Backgrounds
| Token | Value | Use |
|---|---|---|
| `bg-base` | `#0d1117` | Code block and diff background (Shiki's Dark+ `#1E1E1E` is replaced with it) |
| `bg-app` | `#030712` (Tailwind `gray-950`) | App shell / page background, dark mode |
| `gray-850` | `#1a2234` | Secondary surface |
| `gray-750` | `#283141` | Tertiary surface / hover state |

### Text & links
| Token | Value | Use |
|---|---|---|
| `text-prose` | `#d4d4d4` | Body text in rendered markdown |
| `link` | `#4fc1ff` | Links |
| `link-hover` | `#7dd3fc` | Link hover state |

### Markdown headings (rendered preview)
| Token | Value |
|---|---|
| `h1` | `#9cdcfe` |
| `h2` | `#dcdcaa` |
| `h3` | `#c586c0` |

### Code
| Token | Value | Use |
|---|---|---|
| `code-inline-text` | `#ce9178` | Inline code text |
| `code-inline-bg` | `rgba(0,0,0,0.35)` | Inline code background |

### Structure
| Token | Value | Use |
|---|---|---|
| `blockquote-border` | `#416e47` | Blockquote left border |

### Diff viewer (after JetBrains' Darcula diff colors)
Deleted lines are **gray, not red**, as in JetBrains IDEs. Each kind has a row tint, a stronger word-level tint for the changed words of a paired line, and a mark color for the center band between the panes.

| Kind | Row | Word | Mark |
|---|---|---|---|
| Inserted (`diff-added`) | `#294436` | `#3d6b4f` | `#5a9e6f` |
| Deleted (`diff-deleted`) | `#3e4041` | `#5f6262` | `#8a8e90` |
| Modified (`diff-modified`) | `#2b3d54` | `#3f5f86` | `#5b8ac4` |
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

- **3-column file browser**: folder column → file column → breadcrumb, each independently scrollable, clicking a folder narrows the file column.
- **Bottom file-browser panel** (DevPlanner's layout): a panel above a bottom bar, so the folder and file columns get the full window width and the page keeps its own. The bar shows the open file's breadcrumb and git state, and a chevron slides the panel up or down. VaultView's panel can also be resized by dragging its top edge, and its open state and height persist. Files are listed in as many columns as fit, as date stamp plus title (`parseVaultFilename`).
- **Markdown preview pane**: custom heading colors, styled blockquotes, syntax-highlighted code blocks, readable line length (don't let prose stretch full-width on wide screens).
- **Git status dot**: small colored circle badge next to a filename, using the git status colors in §1.
- **Compare/diff view**, modeled on JetBrains IDEs: side-by-side panes with aligned rows, or a unified column. Inserted, deleted and modified blocks have their own colors, with word-level highlights inside modified lines. A center band joins each block across the panes. Unchanged runs fold to "N unchanged lines", and F7 / Shift+F7 step through the differences.

## 5. Accessibility

- All text/background pairings above meet WCAG AA contrast at normal text size on the dark backgrounds (`#0d1117`/`#030712`) — verify this holds if you introduce new token combinations, don't assume.
- Status/git colors should never be the *only* signal — pair color with a label or icon shape (e.g. dot + tooltip text, not just a colored dot) so the UI remains usable for color-blind users.

## 6. Light mode

DevPlanner's palette above is dark-mode only. If a future project needs light mode, define a parallel token set rather than trying to auto-invert these values — none of DevPlanner's specific hex choices assume they'll be flipped.
