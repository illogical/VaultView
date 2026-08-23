# Design system

This document captures **DevPlanner's dark theme** as a standard visual identity for HomeBase-family projects. VaultView is the first project to reuse it deliberately; future sibling projects should import these tokens (as a Tailwind theme extension or CSS variables) rather than redefining a palette from scratch. Source of truth for the values below: `c:\LocalDev\Projects\DevPlanner\frontend\tailwind.config.ts` and `frontend\src\index.css`.

## 1. Color tokens

### Backgrounds
| Token | Value | Use |
|---|---|---|
| `bg-base` | `#0d1117` | Code block background (hljs-pre) |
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
- **Monospace / code font**: `'Fira Code', 'Cascadia Code', Consolas, monospace`.

## 3. Styling approach

- **Tailwind CSS v4.x**, utility-first. Use `@apply` for repeated patterns (scrollbars, focus rings, card hover) rather than hand-rolled CSS classes.
- A small `cn()` helper (thin `clsx` wrapper) for conditional class composition — same pattern as DevPlanner, no need for a heavier variant library (e.g. `class-variance-authority`) at this scale.
- **Deliberately no component library** (no MUI, shadcn/ui, Radix, etc.). Build components directly with Tailwind utilities. This keeps the bundle small and the look consistent with DevPlanner's hand-built components.
- **Syntax highlighting**: `highlight.js` for rendered code blocks.
- **Markdown rendering**: `marked` with a custom `Renderer` for the heading-color overrides above.

## 4. Component patterns to replicate

These are proven UI patterns from DevPlanner's SourceManager worth reimplementing (not copy-pasting — DevPlanner is a separate private repo) in any project that browses/previews markdown:

- **3-column file browser**: folder column → file column → breadcrumb, each independently scrollable, clicking a folder narrows the file column.
- **Slide-out drawer**: bottom or side panel that hosts the browser without navigating away from the current view.
- **Markdown preview pane**: custom heading colors, styled blockquotes, syntax-highlighted code blocks, readable line length (don't let prose stretch full-width on wide screens).
- **Git status dot**: small colored circle badge next to a filename, using the git status colors in §1.
- **Compare/diff view**: side-by-side or unified diff rendering for a file against a ref, styled consistently with the markdown preview (not a raw `<pre>` dump).

## 5. Accessibility

- All text/background pairings above meet WCAG AA contrast at normal text size on the dark backgrounds (`#0d1117`/`#030712`) — verify this holds if you introduce new token combinations, don't assume.
- Status/git colors should never be the *only* signal — pair color with a label or icon shape (e.g. dot + tooltip text, not just a colored dot) so the UI remains usable for color-blind users.

## 6. Light mode

DevPlanner's palette above is dark-mode only. If a future project needs light mode, define a parallel token set rather than trying to auto-invert these values — none of DevPlanner's specific hex choices assume they'll be flipped.
