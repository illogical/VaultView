---
type: decision
title: "VaultView: direction after agents move to a GitHub PR workflow"
description: "Records the 2026-12-22 discussion: the MCP surface is frozen, agent writes move to GitHub PRs, two UI ideas are designed but parked, and whether VaultView is still needed is an open question with a trial to settle it."
tags: [Plan, Software, Review]
status: draft
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView: direction after agents move to a GitHub PR workflow

## Summary

On 2026-12-22 Matt came back to VaultView after a break and questioned its purpose:

1. **Agent writes move to GitHub PRs.** ChatGPT and Codex already write to AgentVault only through PRs, which Matt reviews on GitHub from any device. Hermes edits the local checkout, and the changes wait there uncommitted until Matt remembers to review them. The proposal is to move every agent to PRs, with a rule to reuse an open PR for related changes. It is recorded in AgentVault PR #11 (`10-Projects/agentvault/2026-12-22_19-03-38-vaultkeeper-github-pr-workflow.md`) and will be designed in a separate conversation.
2. **VaultView's agent features have no user any more.** The MCP server and the `vaultview-writer` skill (Phase 6) exist so that agents can write compliant notes. Vault Keeper (`vault.js new`, `route`, `doctor`) now does that inside AgentVault, and the vault's CI checks every PR. **Decision: freeze the MCP surface.** Keep the code and its tests, add nothing to it, and defer Phase 6.
3. **Is VaultView obsolete?** With PR review on GitHub, Matt asked whether the web app is still needed at all. This is **open**; see below.

## Is VaultView still needed? (open)

### What GitHub already covers

- Reviewing agent changes: PR list, per-file diffs, the rendered "rich diff" for markdown, comments, merge. It works on every device, and Matt already uses it.
- Reading notes: GitHub renders markdown and resolves relative links between notes. Obsidian (with Synology Drive sync) covers reading and editing on Matt's own machines.
- Nothing needs to be hosted: no container, no Tailscale Service, nothing to upgrade.

### What only VaultView does today

- Navigation built for this vault: the search palette with usage ranking, the folder column chain, recent files, and keyboard control throughout.
- A JetBrains-style full-context diff (side by side, word-level highlights, folding, F7). GitHub's diff is good but more generic.
- Git actions on the local checkout (stage, unstage, discard, commit), which matter less once agents stop writing there.
- The Cobalt2 look and the typography Matt likes.

### Assessment

For the workflow Matt described, GitHub covers the core need: reviewing what agents wrote, from any device. VaultView's remaining advantages are about comfort (faster navigation, a nicer diff and reading view), not things Matt can't do otherwise. That does not justify building a GitHub-backed PR review page (design C below), which would mostly rebuild what GitHub already does well.

### Recommended next step: a short trial, not more building

- For about two weeks, review all agent PRs on GitHub only, once Hermes uses PRs too.
- Write down each time GitHub is clumsy for this vault, for example: reviewing several PRs in a row, reading a long rendered note, finding a note by name, following links across notes, or reading on the phone.
- Then decide:
  - **No real friction:** retire VaultView like HomeBase. Stop the container, remove `svc:vault`, and archive the repo with a closing note.
  - **Friction only when reading or navigating the vault:** keep VaultView as a personal reader and build design B (and maybe Phase 3h, code-file viewing). Don't build design C.
  - **Friction when reviewing PRs:** only then revisit design C.
- Until the trial ends, nothing new is built. The running container costs little, so it can stay up, or it can be stopped to save memory on tiny-tower.

## Parked designs

Written down so the thinking isn't lost. Neither is approved for building.

### B. Reveal the open file in the browser, and in-app links (Phase 3m)

Matt's requirements (2026-12-22): links that open files are an important feature; when the file browser opens, the open file should be selected; and a button should bring the browser straight to the open file and focus it.

What happens today:

- `/view?path=…` deep links already work (the server returns `index.html` for client routes).
- The browser's folder is `browserFolder ?? dirname(currentPath)` (`FileBrowserPanel.tsx`). Once you've browsed anywhere, `browserFolder` stays set. A file opened later from a link, the palette or Recent doesn't move the browser, so it opens on the old folder.
- The open file's row is highlighted but never scrolled into view (`FileColumn.tsx`; `FolderColumn.tsx` does scroll).
- Ctrl/⌘+B focuses the browser's last cursor (`cursorFor`), not the open file.
- Relative links between notes, like `../../20-Knowledge/…md` (the vault uses them everywhere), are passed through by marked as plain `<a href>`. Clicking one leaves the app's routes and lands on "Page not found".

Design:

- **The browser follows the open file.** When the open file changes, and whenever the browser opens (Files button, chevron, Ctrl/⌘+B), reset `browserFolder` to `null`, so the folder comes from the open file. An explicit `openBrowserAt(folder)` (from a bottom-bar breadcrumb) still wins.
- **Scroll the selected file into view** in `FileColumn`, the way `FolderColumn` already does.
- **One `revealOpenFile()` store action**, used by a "Show open file" button in the browser header (a crosshair icon, disabled when no file is open), by a new Ctrl/⌘+Shift+E shortcut (VS Code's reveal key), and by the palette's existing "Reveal" action and `revealInBrowser` command (`SearchPalette.tsx`), which today each call `openBrowserAt(dirname)` plus `requestBrowserFocus` themselves. The focus request becomes `false | "cursor" | "selected"`, so a reveal focuses the open file through `initialCursor` (`lib/browser-keys.ts`), while Ctrl/⌘+B keeps its last-cursor behavior.
- **Links:** a pure `lib/vault-links.ts` resolves each `href` against the open file's path: a relative `.md` link becomes `/view?path=…#anchor`, a folder link opens the browser there, and an external link gets `target="_blank" rel="noopener"`. A marked `link` renderer rewrites the `href` at render time, so hover, middle-click and copying the link all work. A click handler in `MarkdownPreview` turns a plain left click on an internal link into a router navigation. Headings get GitHub-style slug ids so `#anchor` scrolls. A link to a missing note shows ViewPage's existing "not found" notice. Obsidian `[[wikilinks]]` are out of scope.
- **Tests:** store actions, link resolution (relative, `../`, encoded spaces, anchors, external, folder), DOM tests for the button and the focus, and an e2e test that opens a file through a link and then opens the browser.

### C. Review agent pull requests in VaultView (Phase 3n)

Built only if the trial shows PR review on GitHub is a real problem. Matt's UX requirements: a PR list in chronological order, newest first, and quick switching between PRs to review their diffs, fitted carefully into the existing UI.

UX:

- **A new top-level `/pulls` page**, as a fourth nav tab ("Pull requests", Alt+4). It shows a count badge of open PRs, refreshed on window focus with the same throttle as the browser. A PR is a multi-file change, so it gets its own page instead of being squeezed into the per-file View, Editor and Diff pages.
- **Layout, in the same shape as today** (list on the left, content on the right): the PR list replaces the Recent sidebar on this page.
  - The list is newest first by creation, with Open / Merged / All tabs (Open by default).
  - Each row shows `#number`, the title (two lines at most), a branch-kind chip (`plan/`, `notes/`, `codex/` …), the author, relative time, the file count and the +/− counts.
  - The selected row uses the Cobalt2 yellow selected state.
- **The selected PR:**
  - A header with the title, `#n`, `branch → main`, author, dates, state and "Open on GitHub ↗".
  - Then a compact file list, and the content for the chosen file.
  - **Diff / Preview per file:** Preview renders the PR's version of the note with `MarkdownPreview`. Most agent PRs add new notes, and an all-green diff is useless for those, so added files default to Preview and modified files to Diff.
  - The diff reuses `DiffView` as it is, labelled "main (merge base)" and "#n".
- **Fast switching:**
  - J / K for the next or previous PR, N / P for the next or previous file (not while typing); ↑ / ↓ with roving tabindex inside the list; F7 still steps through changes. All of these go in the `SHORTCUTS` table and the overlay.
  - Diffs are cached by head SHA, which never changes for a given push, so switching back is instant. The next PR's file list is prefetched.
- **Deep links:** `/pulls?pr=11&file=…&mode=diff|preview`.
- **Narrow windows:** below about 1100 px the list folds into a PR switcher in the header.
- **Read-only:** approve and merge stay on GitHub.

Backend:

- Settings `GITHUB_TOKEN` (fine-grained, read-only, this one repo) and `GITHUB_REPO` (by default read from the vault's `origin`). The token is never sent to the browser. Without it, the page shows how to set it up.
- **List:** one GitHub GraphQL query returns number, title, state, draft, dates, author, head and base refs and SHAs, additions, deletions, changed files, URL and merge commit.
- **Diffs and contents from a bare mirror** at `${DATA_DIR}/pr-mirror.git`, fetched on demand (`refs/pull/N/head` and `main`). Auth goes through `GIT_CONFIG_*` env, the same mechanism the entrypoint uses for `core.fileMode`. VaultView never touches the vault's own `.git`.
  - Open PR: `git diff --unified=FULL merge-base(base, head) head -- path` (`FULL_CONTEXT_LINES`, `runGitRaw`).
  - Merged PR: `mergeCommit^1..mergeCommit`. This works for both merge commits and squash merges; a three-dot diff would come out empty once the PR is in `main`.
  - Contents: `git show head:path`.
- The fetch also makes the Phase 4 item "mount SSH keys or a token" real.

## Changes made in this session

- AgentVault PR #11: the Vault Keeper PR-workflow proposal (a draft note, plus the regenerated indexes).
- `docs/TASKS.md`: Phase 6 marked deferred; Phases 3m and 3n added as parked, pointing here.
