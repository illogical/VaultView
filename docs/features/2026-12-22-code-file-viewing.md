---
type: implementation-plan
title: "VaultView: view code and config files, not only markdown"
description: "Let the browser list and the View page show text files that Shiki can highlight (json, ts, js, yaml, …), view-only, reusing the markdown preview's highlighter."
tags: [Plan, Software, UI]
status: proposed
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView: view code and config files, not only markdown

## Objective

VaultView lists and shows only `.md` files. The vault also holds about 37 other text files, outside hidden folders: 27 `.json`, 5 `.ts`, 2 `.js`, 1 `.yaml`, plus a few others. The app already ships Shiki with 22 VS Code grammars for markdown code blocks, so showing these files costs little and makes VaultView useful beyond markdown.

Markdown stays the main experience. This adds a read-only code view beside it; nothing about the markdown preview or editor changes.

## Effort

Moderate, mostly small changes. Most of the work is reuse:
- `frontend/src/lib/highlighter.ts` already maps extensions to grammars (`ALIASES`: `ts`, `json`, `yml`, `ps1`, …), lazy-loads each grammar, and renders Dark+ with the theme's background.
- The diff view already works for any path.
- The editor's lenient save already refuses non-`.md` files.

## Design

1. **Which files.**
   - The REST tree (`includeHidden: false`) lists `.md`, plus files whose extension resolves through `resolveLanguage` (or `Dockerfile`).
   - Keep one shared extension list in `src/` (backend) and check it against the frontend's `ALIASES` in a test, so the two can't drift.
   - MCP `vault_tree` stays markdown-only, unchanged.
2. **Reading.**
   - `GET /api/vault/file` for a non-`.md` path skips gray-matter: `frontmatter: {}`, `body` = raw text, plus the existing `content`, `mtimeMs` and `gitStatus`.
   - Refuse files over 1 MiB (413) and files with a NUL byte in the first 8 KiB (415, binary).
   - `.md` behaviour is unchanged. MCP `vault_read_file` stays markdown-only.
3. **Viewing.**
   - ViewPage picks a component by extension. Markdown → `MarkdownPreview`, as today. Anything else → a new `CodeView`: the whole file through `highlightCode` with line numbers, in the theme's editor font.
   - The header shows the language label (`LANGUAGE_LABEL`).
4. **Editing.** View-only at first: the Edit link is hidden for non-markdown files. Diff and the git panel (stage/commit) work as they already do for any path.
5. **Browser rows.** Non-markdown files show their full name with the extension, because `parseVaultFilename` only knows vault note names. A small language tag is optional.

## Out of scope

- Editing code files.
- Images and other binaries.
- A hidden-files toggle. It is a separate idea: a settings page.

## Steps

- [ ] Shared viewable-extension list (backend) and a drift test against the frontend `ALIASES`
- [ ] `listTree` option `viewable: "markdown" | "text"`; REST passes `"text"`
- [ ] `GET /file` raw branch with size and binary guards
- [ ] `CodeView` component; ViewPage branch; Edit hidden for code files
- [ ] Tests (route guards, tree filter, CodeView static render), SPECIFICATION.md, README, TASKS

## Verification

- `bun run test`, `bun run typecheck`.
- In the browser: open a `.json` and a `.ts` file from the vault. They are highlighted, with line numbers and no Edit button, and Diff works on them.
- A large or binary file gets a clear error, not a hang.
