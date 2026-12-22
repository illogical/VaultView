---
type: implementation-plan
title: "VaultView: Cobalt2-inspired color theme"
description: "Replace the near-black DevPlanner palette with the navy-and-yellow palette of the VS Code Cobalt2 theme, measured from a screenshot of Matt's editor."
tags: [Plan, Software, UI]
status: done
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView: Cobalt2-inspired color theme

## Objective

Matt prefers the colors of his VS Code setup to VaultView's current page backgrounds and accents. VaultView today paints almost everything `#030712` (near black) with sky-blue accents, so the chrome and the document blend together. VS Code separates its areas with three close navy shades and uses one strong yellow accent for "this is active / selected".

## Source palette (measured, not guessed)

Pixels were sampled from Matt's 2026-12-22 VS Code screenshot. The values match the **Cobalt2** theme:

| Area in VS Code | Measured | Use in VaultView |
|---|---|---|
| Editor background | `#193549` | Main document area, editor textarea |
| Sidebar, title bar, status bar | `#15232d` | App background: recent sidebar, bottom file panel, bottom bar |
| Tab bar, activity bar | `#122738` | Top header; code-block and diff background |
| Selected explorer row | `#0d3a58` | Selected file / active tab background |
| Current-line highlight | `#1f4662` | Hover and raised surfaces (buttons) |
| Active tab text, selected row text, badges, headings | `#ffc600` | Accent: brand, active tab, selected file, h1 |
| Markdown body text | `#e1efff` | Primary text |
| UI labels | `#aaaaaa` | Secondary text |
| Bold text | `#9effff` | Links |
| Checked task / string green | `#a5ff90` | Inline code |
| Git "added" green | `#3ad900` | (Git dots stay as they are, see below) |

Cobalt2's other accents, used for heading levels: orange `#ff9d00` (h2), pink `#fb94ff` (h3), blue `#0088ff` (blockquote rule).

## Design

1. **Tokens, not per-component colors.** `frontend/src/index.css` `@theme`:
   - Redefine `bg-app` (`#15232d`) and `bg-base` (`#122738`). Add `bg-editor` (`#193549`), `bg-titlebar` (`#122738`), `accent` (`#ffc600`), `select` (`#0d3a58`) and `line` (borders).
   - Redefine Tailwind's `gray-*` ramp as Cobalt2-tinted navy and blue-gray. The components use `gray-100…900` for text, borders and button surfaces, so most of the UI follows without edits.
   - Re-point `link`, the heading colors, inline code and the blockquote rule.
2. **Component edits** (small):
   - Active and selected states (nav tabs, the selected file, the current recent file, the diff mode tabs) change from `text-link` to `text-accent` on `bg-select`. Hyperlinks and actions keep `text-link`.
   - `main` gets `bg-bg-editor`, and the header gets `bg-bg-titlebar`.
   - The editor textarea's hard-coded `#0f1620` becomes `bg-bg-editor`.
   - `border-gray-750` becomes `border-line`, since gray-750 is now a hover surface.
3. **Shiki stays on Dark+** for this pass. Its `#1E1E1E` background is replaced with the new `bg-base` (`#122738`). A Cobalt2 syntax theme for code blocks would be a separate change, because Shiki doesn't bundle one.
4. **Diff colors and git dots keep their meaning** (JetBrains diff semantics, git state). Inserted and deleted read fine on navy. Darcula's modified blue (`#2b3d54`) almost vanished on `#122738`, so modified is lighter: row `#274d72`, word `#3a6fa3`, mark `#5b9ae0`.
5. **Dark scrollbars** (`color-scheme: dark`, thin navy thumbs), so the default light Windows scrollbars don't break the look.
6. **Contrast.** Primary text `#e1efff` (10.9:1 on `#193549`), secondary `#aaaaaa` (5.5:1) and label gray `#8a9cad` (4.5:1) pass WCAG AA. The placeholder gray `#687c8f` (3.0–3.7:1) does not, as with the old palette; it is only used for de-emphasized text.

## Docs

`docs/DESIGN.md` §1 records the new palette and notes the departure from DevPlanner's palette (Matt's preference, 2026-12-22). `docs/TASKS.md` gets a Phase 3f entry.

## Verification

- `bun run test` (the highlighter test asserts the replaced background color).
- Playwright screenshots of the view (with code blocks), editor and bottom panel against the running instance on 17114, compared before and after.

## Outcome (2026-12-22)

- Done as designed. The bottom bar also takes `bg-titlebar`, so the window is framed top and bottom like VS Code's tab bar and status bar. Text selection is Cobalt2 blue (`#0050a4`).
- `bun run test`: 296 pass, 0 fail.
- Before and after Playwright screenshots of the view page (prose, blockquote, inline code, code blocks), the editor and the bottom panel. The diff viewer was checked side by side and unified, by rewriting the diff request's `ref` in the browser to an older commit, so the vault was only read.
