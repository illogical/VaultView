---
type: implementation-plan
title: "VaultView: Bun runtime, editor + git UI, standalone Tailscale deploy"
description: "Plan to move VaultView to Bun, port DevPlanner's Doc Manager editor and git UI, and deploy as a standalone Tailscale Service."
tags: [Plan, Software, API]
status: draft
owner: "Matt / Agent"
created: 2026-12-21
updated: 2026-12-22
---

# VaultView: Bun runtime, editor + git UI, standalone deploy

## Objective

Make VaultView the single, decoupled markdown **viewer and editor** for AgentVault, reachable over
Tailscale. It replaces two earlier attempts:

- **VaultPad** (Feb–Mar 2026): Bun + Preact prototype. A source snapshot lives in the DevPlanner
  repo at `docs/prototypes/VaultPad/` (commit `1276c2d`), and it was served at
  `vaultpad.<tailnet>.ts.net`.
- **DevPlanner Doc Manager** (Phase 22, Mar–Aug 2026): VaultPad rebuilt in React 19, Zustand and
  Tailwind 4 inside the Kanban app. It is the most mature version of the feature set, but it is
  coupled to the Kanban board and card model.

VaultView already has the decoupled backend, the metadata-enforced API and MCP tools (Phases 0–3).
This plan adds the editor and git UI from Doc Manager, switches the runtime to Bun, and ships
VaultView as its own Docker container on a Tailscale Service.

## Decisions (2026-12-21)

| Question | Decision | Why |
|---|---|---|
| Where to resume | VaultView, porting DevPlanner Doc Manager **in pattern** | VaultView has the clean backend and MCP layer. Doc Manager has the mature UI. VaultPad is superseded and its source is already on GitHub. |
| Runtime | **Bun** (runtime + package manager), keeping Express, Zod, the MCP SDK, Vite and Vitest | Most independent tests show Express using less RSS on Bun than on Node, though results vary by workload. The library stack stays unchanged, so going back to Node remains cheap. |
| Portability rule | No Bun-only APIs (`Bun.serve`, `Bun.file`, `bun:sqlite`, `Bun.$`) in `src/` | Keeps the option to return to Node open. |
| Editor save strictness | **Lenient for humans**: the browser editor saves raw content, with path and reserved-file safety checks, and reports frontmatter warnings | Human edits must never be blocked by metadata. The strict `PUT /api/vault/file` and the MCP tools are unchanged for agents. |
| HomeBase | **Retired.** The HomeBase adapter phase is dropped | Matt is moving away from HomeBase and prefers separate Docker containers. |
| Tailnet exposure | Standalone container on loopback `127.0.0.1:17108`; the host (`tag:dev-service-host`) advertises **`svc:vault`** with `tailscale serve`, the same way as the other tailnet services | Matches the existing tailnet pattern, needs no new tags and no auth key in the container. Matt will supply the tailnet policy file to update with `tagOwners`, `autoApprovers.services` and grants. |

## Phases

### 0b — Bun runtime migration
- `bun install`, which creates `bun.lock` and removes the `package-lock.json` files (root and
  frontend).
- Scripts: `bun --watch src/dev.ts` replaces nodemon + tsx; `bun scripts/mcp-smoke-test.ts`.
  Keep `concurrently` for dev orchestration.
- Tests: run Vitest under Bun first. Evaluating Bun's built-in test runner is deferred.
- Measure idle RSS and RSS under load for Node vs Bun on the same build, and record the results
  below.
- Update `ARCHITECTURE.md` §1, `README.md` and `engines`.

### A — Backend additions
- `vault-git.service.ts`: single-file `stage`, `unstage`, `discard` and `commit`; a git-state model
  that matches DevPlanner's final semantics (`staged-new`, modified-staged); a staged
  (HEAD→index) diff. Avoid the porcelain `trim()` bug documented in DevPlanner's
  `docs/features/doc-manager/11-git-panel-state-accuracy.md`.
- Routes `POST /api/vault/git/{stage,unstage,discard,commit}`.
- `PUT /api/vault/file/raw`: a lenient save. It keeps traversal and reserved-file protection, does
  not rewrite `updated`, and returns `frontmatterWarnings[]`. It accepts an optional
  `expectedMtime` and returns 409 if the file changed since load, which guards against concurrent
  Obsidian edits.
- Zod schemas, tests, and the matching `SPECIFICATION.md` updates.

#### A — detailed design (Phase 3c, written 2026-12-22 before implementation)

**A1. Non-blocking git.** `runGit` becomes `async` over `child_process.spawn` (stdin ignored,
stdout collected as `Buffer`s and decoded once, so multi-byte UTF-8 split across chunks is safe).
Every git call also gets `--literal-pathspecs` (a path such as `*.md` or `:(top)` is a literal file
name, not a glob or pathspec magic) and `GIT_TERMINAL_PROMPT=0`. Read-only commands run with
`GIT_OPTIONAL_LOCKS=0`, so `git status` never takes `index.lock` and can't contend with a write.
`getGitStatus`, `getGitDiff` and `isGitUsable` return Promises; the routes, `/api/health` and
`src/mcp/tools.ts` `await` them. REST/MCP request and response shapes are unchanged.

**A2. Status parsing.** We use `git status --porcelain=v1 -z --untracked-files=all`. A probe on git
2.52 showed that plain v1 quotes paths with spaces (`"a b.md"`), octal-escapes non-ASCII
(`"caf\303\251.md"`) and collapses a new untracked folder to `new dir/`. The existing parser
returned all three wrong. `-z` removes quoting, and `-uall` lists files inside untracked folders.
The parser is a pure exported function, `parsePorcelainZ`, that reads the two-character XY code by
position and never trims a record. That is the DevPlanner doc-11 regression: `trim()` on
` M file` dropped the leading space and turned "modified" into "staged". Renames and copies consume
the extra NUL-separated source path.

**A3. State model** (DevPlanner's final semantics). There is a single shared `GitState` enum:
`clean | modified | staged | staged-new | modified-staged | untracked`.

| XY | State |
|---|---|
| `??` | `untracked` |
| X ≠ space and Y ≠ space (e.g. `MM`, `AM`, `AD`) | `modified-staged` |
| `A ` | `staged-new` |
| other X ≠ space, Y = space | `staged` |
| X = space, Y ≠ space | `modified` |

`GitStatusEntry.status` and `FileRecord.gitStatus` gain the two new values. This is additive: agents
that call `vault_git_status` may now see `staged-new` or `modified-staged`. The frontend `GitStatus`
type and the dot's color/label maps are extended to match. That is only a type fix so the existing
dot keeps rendering. The UI itself stays in 3d.

**A4. Path rules for every git route.** A shared `resolveGitPath` resolves through
`resolveVaultPath` (traversal → 400), then rejects the vault root itself and any `.git` segment
(case-insensitive) → 400. It returns the normalized POSIX path that is passed to git and echoed in
responses. Reserved files: `discard` refuses `index.md`/`log.md` with 403 because it rewrites file
content. `stage`, `unstage` and `commit` are allowed, because they record content that some other
process wrote and never change it; otherwise a changed `index.md` could never be committed from the
UI. If git reports `pathspec … did not match`, the route returns 404.

**A5. Write operations** (single file, all serialized, see A7):

| Op | Allowed from | Command | Result |
|---|---|---|---|
| stage | any (idempotent) | `git add -- p` | untracked → staged-new, modified → staged, modified-staged → staged/staged-new |
| unstage | any (idempotent) | `git restore --staged -- p`; if HEAD doesn't resolve, `git rm --cached -q -- p` | staged → modified, staged-new → untracked, modified-staged → modified (working tree kept) |
| discard | `modified`, `modified-staged` only | `git restore --worktree -- p` | modified → clean, modified-staged → staged/staged-new |
| commit | `staged`, `staged-new` only | `git commit --only -m msg -- p` | → clean; other staged files stay staged |

- `discard` on an `untracked` file is **refused** (409 `UNTRACKED`), not deleted. An untracked note
  has no committed copy, so deleting it could not be undone, and the vault holds hand-written notes.
  `discard` on `clean`/`staged`/`staged-new` → 409 `NOTHING_TO_DISCARD`.
- `commit` on `clean`/`modified`/`untracked` → 409 `NOTHING_STAGED`. On `modified-staged` → 409
  `UNSTAGED_CHANGES`, the same rule DevPlanner's panel enforces (doc 11, bug 2), now enforced in the
  backend too. Because the state must be `staged`/`staged-new`, the working tree equals the index for
  `p`, so `--only` commits exactly the staged content and doesn't touch anything else in the index.
- The message is trimmed and must be non-empty (Zod, 400). Responses are `{ path, state }`. Commit
  also returns `commit` (full SHA) and `message`. State errors are
  `409 { error, code, path, state }`.

**A6. Commit author.** The production container has no git identity. Each of name and email is
resolved independently, in this order:
1. `VAULT_GIT_AUTHOR_NAME` / `VAULT_GIT_AUTHOR_EMAIL` (ConfigService, from env or `.env`)
2. the vault's effective git config (`git config --get user.name|user.email`), so a dev run on the
   host commits as the developer
3. the defaults `VaultView` / `vaultview@localhost`

The result is passed to `git commit` as `GIT_AUTHOR_*` and `GIT_COMMITTER_*` env vars. Nothing is
written to any git config.

**A7. Concurrency.** `withVaultWriteLock(vaultRoot, fn)` is a per-vault promise-chain mutex keyed by
the resolved root, lowercased on win32. It wraps the entire read-state → git → read-state sequence
of stage, unstage, discard and commit, plus the raw save's mtime check and write, so a precondition
can't go stale mid-operation. A failed operation releases the lock. Different vaults don't block
each other. The mutex only covers this process. If another process (Obsidian Git, a host terminal)
holds `index.lock`, a write retries with backoff (about 1.5 s total), then returns
`503 { code: "GIT_LOCKED" }` with `Retry-After: 1`.

**A8. Staged diff and ref safety.** `GET /api/vault/git/diff` accepts an optional
`mode=working|staged` (REST-only extension, `GitDiffQuery`; the MCP `GitDiffInput` is unchanged).
`staged` runs `git diff --cached <ref>` (HEAD→index). The result echoes `mode`. All diffs pass
`--no-color --no-ext-diff`, so the user's git config can't inject ANSI or an external tool. `ref`
is currently placed before `--` without validation, so `ref=--output=/x` is option injection. It is
now rejected if it starts with `-`, and must resolve via `rev-parse --verify --quiet <ref>^{commit}`.
A bad ref returns 400 `INVALID_REF` (it used to return 500).

**A9. `PUT /api/vault/file/raw`** (REST only; the strict `PUT /api/vault/file` and all MCP tools are
unchanged). The body is `{ path, content, expectedMtimeMs? }`.
- Guards: traversal and `.git` paths → 400, reserved file → 403, a non-`.md` target → 400 (the
  editor never overwrites `.obsidian/*` or `.gitignore`), missing file → 404. Creating files stays
  `POST`.
- Under the vault lock, if `expectedMtimeMs` is given and differs from
  `Math.floor(stat.mtimeMs)` → `409 { code: "STALE", currentMtimeMs }`, and nothing is written.
- Writes `content` byte-for-byte. `updated` is not touched and line endings are not converted.
- Returns `{ path, mtimeMs, gitStatus, frontmatterWarnings: [{ field, message }] }`.
- Warnings come from `collectFrontmatterIssues`, the same checks the strict path runs (YAML parse,
  non-empty `type`, tags in the vocabulary and 2–5 entries, `status`). The strict path now throws the
  first issue from that list, with the same messages and status codes as before.
- `GET /api/vault/file` gains `mtimeMs` (REST route only, so the MCP `vault_read_file` output is
  unchanged), which gives the editor its `expectedMtimeMs`.

**A10. Tests** (scratch vault only; `createTestVault` gains `autocrlf` and `identity` options and
pins `core.autocrlf=false` by default, so the host's global config can't change results):
- parser unit tests, including the leading-space regression
- every state transition in A5
- every refusal: commit with nothing staged, unstaged changes, discard on untracked, clean or
  reserved files
- paths with spaces and non-ASCII names; files inside a new untracked nested folder
- traversal, `.git`, absolute paths and pathspec-glob attempts on every git route
- CRLF with `core.autocrlf=true`, which must not show false "modified" after a rewrite, an LF save
  or a stage/commit cycle
- author resolution, all three tiers, with global git config isolated
- concurrency: 12 parallel stages and commits, mixed parallel ops, mutex ordering, release on
  failure, an external `index.lock` that clears (retry succeeds) and one that persists (503)
- an event-loop test that fails under `spawnSync`, plus a source scan that forbids sync child-process
  APIs in `src/`
- route tests for every new endpoint and error code
- raw-save tests: verbatim bytes, warnings, 409 on a stale mtime; the strict PUT is unchanged

### B — Frontend (port DevPlanner Doc Manager in pattern)
- Routes `/view`, `/editor`, `/diff?path=…` (the same URL shape as VaultPad) and a top nav.
- A Zustand store (file, git and UI slices).
- Editor: raw text plus live preview, an unsaved-changes guard, Ctrl+S, and a frontmatter-warning
  banner.
- Git panel (stage, unstage, discard, commit), a diff mode switcher, and a recent-files sidebar.
- Reference: DevPlanner `frontend/src/pages/{Viewer,Editor,DiffViewer}Page.tsx`,
  `components/doc/*`, `store/slices/gitSlice.ts`.

#### B — detailed design (Phase 3d, written 2026-12-22 before implementation)

Lessons from DevPlanner doc 11 that this design carries over: commit only from `staged`/`staged-new`
(not `modified-staged`), a warning banner for `modified-staged`, refresh the status after every save
and git action, and never let an action on one file overwrite the open file's indicator. Doc 05
adds: status polls every 30 s only while the tab is visible, and untracked files get Stage only.

**B0. One additive REST field.** `GET /api/vault/file` also returns `content`, the raw text exactly
as on disk, frontmatter included. The editor needs it, because `frontmatter` + `body` can't
round-trip key order, quoting or CRLF. It is REST-only, so the MCP `vault_read_file` output is
unchanged. `SPECIFICATION.md` §4 is updated, and a route test covers CRLF bytes.

**B1. Stack.** The frontend adds `react-router-dom` ^7 and `zustand` ^5, the same versions DevPlanner
uses, and no other runtime dependency. Diff rendering uses the server's unified diff text (no `diff`
package). Frontend tests live in `test/frontend/` and use the Vitest API, so `bun test` and
`test:node` run them. Store tests mock `fetch`. Component tests use `renderToStaticMarkup`, so no
DOM library is needed. The root `typecheck` script also runs the frontend typecheck, which covers
`test/frontend/`.

**B2. Routes and shell.** `createBrowserRouter`, a data router, because `useBlocker` needs one.
- `/view?path=`, `/editor?path=`, `/diff?path=…&mode=working|staged`; `/` redirects to `/view`.
  Unknown client routes get a "Not found" card (the server already falls back to `index.html`).
- Header: VaultView, the tabs View · Editor · Diff (they keep `path` between tabs), and a Browse
  button that opens the slide-out file browser (`DESIGN.md` §4).
- Left column: the recent-files sidebar (collapsible).

**B3. Store** (Zustand, one slice per concern in `frontend/src/store/`):
- `fileSlice`: the loaded `file` (path, frontmatter, body, content, mtimeMs, gitStatus) and its
  load state. `loadFile(path)`.
- `editorSlice`: `draft`, `saved` (text as last loaded or saved), `saveState`
  (`idle | saving | saved | error | stale`), `warnings`, `staleMtimeMs`, `setDraft`,
  `save({ overwrite })`, `reloadFromDisk()`.
- `gitSlice`: `statusByPath`, `busy`, `error`, `commitMessage`, `refreshStatus(path)`, `stage`,
  `unstage`, `discard`, `commit`.
- `uiSlice`: `browserOpen`, `recentOpen`, `gitPanelOpen`, `recent` (localStorage, newest first, max 10).
- Pure rules in `frontend/src/lib/git-rules.ts`: `canStage`, `canUnstage`, `canDiscard`, `canCommit`,
  `diffModesFor(state)`, plus `isDirty(draft, saved)`, which ignores CRLF vs LF.
- The store enforces the same rules as the UI. An illegal action (commit on `modified-staged`,
  discard on `untracked`) returns without calling `fetch`.

**B4. Editor.** A split layout: textarea on the left, live preview on the right (frontmatter
stripped). Ctrl/Cmd+S saves, and Tab inserts two spaces (DevPlanner `EditorPane`). A save sends
`{ path, content: draft, expectedMtimeMs }`. The response gives `mtimeMs` for the next save,
`gitStatus` for the dot (the status is refreshed from the save response, not a separate GET), and
`frontmatterWarnings` for a yellow banner.
- Unsaved-changes guard: `useBlocker` for in-app navigation (a confirm), and `beforeunload`.
- Save state line: Saving… / Saved / Unsaved changes / Save failed.
- Only `.md` files are editable. Other files show a notice, and the save control is disabled.
- **STALE (409):** the draft is kept. The banner offers exactly two actions: **Reload from disk**
  (after a confirm, because it discards the draft) and **Overwrite** (re-sends without
  `expectedMtimeMs`).
- Warnings come only from a save response, because `GET /file` doesn't return them. The banner
  stays until the next save.

**B5. Git panel.** It sits under the document header on the view, editor and diff pages. It opens
from the status badge.

| State | Stage | Unstage | Discard | Commit | Notes |
|---|---|---|---|---|---|
| `clean` | — | — | — | — | "All changes committed." |
| `modified` | ✓ | — | ✓ | — | Link to the working diff |
| `staged` | — | ✓ | — | ✓ | Link to the staged diff |
| `staged-new` | — | ✓ | — | ✓ | New file; default message `Add <name>` |
| `modified-staged` | ✓ | ✓ | ✓ | — | Yellow warning; the commit form is hidden |
| `untracked` | ✓ | — | — | — | Never a discard button |

- Discard is disabled while the editor has unsaved edits ("Save or reload first"). Discard rewrites
  the file on disk, and a later save would undo it.
- After a discard of the open file, the content is reloaded, because the disk changed.
- Commit: Enter commits, Shift+Enter adds a newline. The message is trimmed and must be non-empty.
- Status polling: every 30 s, only while the tab is visible and no action is running. It refreshes
  the open file's state with `GET /git/status?path=`, never the draft.

**B6. Diff page.** Mode tabs come from `diffModesFor(state)`:
- `modified` → Working (HEAD→working)
- `staged`, `staged-new` → Staged (HEAD→index)
- `modified-staged` → Staged and Working
- `clean` → Working (shows "No differences.")
- `untracked` → no tabs, and a "Not tracked by git" message

The tab is kept in `?mode=` and defaults to the first tab. The diff is rendered with the existing
`DiffView`. `staged-new` shows a "New file, no previous commit" note. The git panel is on this page
too.

**B7. Recent files.** Each successful file load adds the path to the front of `recent`, capped at
10, in `localStorage` (`vaultview.recentFiles`). The sidebar shows each entry's status dot. A failed
load removes the entry.

**B8. File browser.** The existing folder and file columns move into a slide-out drawer. Clicking a
file navigates to `/view?path=`. The dots come from the tree annotation, overridden by
`statusByPath`. The tree reloads each time the drawer opens.

**B9. Frontend tests (`test/frontend/`).** Covered:
- `git-rules`: every state against every action, and each refusal.
- `markdown`: frontmatter stripping and the CRLF-insensitive dirty check.
- Store, with mocked `fetch`: load; edit makes the file dirty; save success takes the status from
  the response and clears dirty; a 409 keeps the draft and sets stale; reload clears the draft;
  overwrite omits `expectedMtimeMs`; stage, commit and discard update state; illegal actions make no
  request; the recent list cap.
- Components, via SSR: the panel's buttons for each state; the `modified-staged` warning; the stale
  banner has both buttons; no Discard for `untracked`.

**B10. Verification.** `bun run test`, `bun run test:node`, `bun run typecheck` (backend and
frontend), `bun run mcp:smoke`, and `bun run build:frontend`. Docker: copy the vault to a scratch
folder and mount it in a throwaway container from the same image. Then check with curl: `content`
bytes (CRLF), a stale PUT returns 409, a save returns `gitStatus`, stage and commit work, and the
SPA is served at `/view?path=`. The real vault is only read, never written.

### C — Docker + Tailscale Service
- A 3-stage Dockerfile on `oven/bun`; dev and prod compose files; the vault mounted read-write;
  SSH keys mounted read-only; `safe.directory` set in the entrypoint; the
  `core.fileMode`/`core.autocrlf` overrides (see DevPlanner commit `318ea95`).
- Loopback-only port `127.0.0.1:17108`; the host advertises `svc:vault` via `tailscale serve` (revised 2026-12-22 to match the existing tailnet pattern instead of a sidecar).
  The app port is not LAN-exposed.
- Return an updated tailnet policy file to Matt, who applies it himself.

### D — Follow-ups
- Point DevPlanner's `ARTIFACT_BASE_URL` and the Scribe/agent links at
  `vault.<tailnet>.ts.net`.
- Re-verify `skills/vaultview-writer/SKILL.md`.

## Verification
- `bun run test` passes after 0b, before any new feature work, and again after A.
- `bun run mcp:smoke` passes, which shows the strict agent path is unchanged.
- Manual run against a scratch vault: browse, edit, save (a non-compliant file saves with a
  warning), status dot, diff, stage, commit, then `git log` to confirm.
- Docker: reach `https://vault.<tailnet>.ts.net/view?path=…` from another tailnet device and
  commit from inside the container.

## Results

### 0b — Bun migration (done 2026-12-21)

**Memory, Node 24.22 vs Bun 1.5.0.** Windows 11, same `tsc` build (`dist/src/index.js`), serving the
real AgentVault (386 `.md` files) read-only. Load was 2,000 GETs at concurrency 20, alternating
`/api/vault/tree` and `/api/vault/file`. Memory is the process Working Set, two rounds per runtime.

| | Node | Bun | Δ |
|---|---|---|---|
| Idle | 64.3 / 64.5 MB | 50.2 / 44.4 MB | ≈ −27% |
| Peak under load | 111.7 / 111.7 MB | 81.1 / 77.2 MB | ≈ −29% |
| 5 s after load | 109.1 / 109.1 MB | 68.8 / 63.1 MB | ≈ −40% |
| Throughput | 22 rps | 22 rps | — |

Throughput is identical because it is bound by `spawnSync('git', …)` in `vault-git.service.ts`,
which blocks the event loop on every file read. The runtime makes no difference there. Moving git
calls to async `spawn` (or caching status) is a follow-up, worth doing before the editor's git panel
starts polling status.

**What changed**
- Bun is the package manager (`bun.lock`, root and frontend). `tsx` and `nodemon` are removed.
- Scripts run on Bun (`bun --watch`, `bun dist/src/index.js`, `bun scripts/mcp-smoke-test.ts`). `start` previously pointed at a
  non-existent `dist/index.js`.
- Tests: `bun test ./test` runs the existing Vitest-API suites unchanged (29/29). `vitest run` on
  Node stays as `test:node` (29/29). `bun --bun vitest` fails: Vitest's module runner under Bun
  resolves `import { z } from "zod"` to undefined, so that combination is not used.
- Pre-existing breakage found and fixed: the fixture vault's content files were never committed
  (only `index.md` was), and on Windows a lowercase-drive cwd made Vitest load `@vitest/runner`
  twice. Every suite was failing before the migration started.
- No Bun-only APIs in `src/`. The built `dist/` still imports and runs on Node.

### A — Phase 3c backend (done 2026-12-22)

Implemented as designed in §A1–A10. Contracts are in `SPECIFICATION.md` §3, §4.1–4.3, §5 and §6.

**Throughput.** The same load as 0b (2,000 GETs, concurrency 20, alternating tree/file) against a
scratch copy of the real vault went from 22 rps to **70–79 rps**. Each request still spawns one
`git status`, which is now the floor on Windows. The event loop is no longer blocked.

**Found while building (fixed, with regression tests):**
- Plain `--porcelain=v1` quoted paths with spaces, octal-escaped non-ASCII names, and collapsed new
  untracked folders to `folder/`. The old parser therefore reported wrong paths and showed files in
  new folders as clean. Fixed with `-z -uall`.
- Diff `ref` was passed to git unvalidated before `--`, so `ref=--output=<file>` was option
  injection. Fixed with ref validation; covered by a route test.
- `GET /api/vault/file?path=.git/config` returned git internals. It now returns 400.
- The reserved-file check was case-sensitive, but on Windows `INDEX.md` is `index.md`. It is now
  case-insensitive.
- Under `core.autocrlf=true`, an LF rewrite of a CRLF checkout is a phantom "modified" with an empty
  diff that persists until `git add` (probed on git 2.52; pinned in a test). A browser textarea
  always yields LF, so the raw save keeps the file's CRLF style (§A9, `SPECIFICATION.md` §5).
- `mcp:smoke` exited 0 even when a tool errored. It now exits 1.

**Lock check.** With `withVaultWriteLock` stubbed out, 3 concurrency tests fail. In one, 12
overlapping single-file commits produced only 8 distinct commits even with the `index.lock` retry.
The lock is what makes the operations safe.

**Docker (tiny-tower).** `docker compose up -d --build`; the production container is healthy and its
`git status` on the real vault is clean, matching the host. Write verification ran against a scratch
copy of the vault, mounted into a throwaway container from the same image and entrypoint, with no
git identity configured:
- a raw save of LF text kept CRLF on disk
- a stale `expectedMtimeMs` returned 409
- working and staged diffs had no `^M`
- `NOTHING_STAGED` before stage; then stage, commit and clean
- a nested new folder with spaces was listed per file and went `staged-new` → clean
- 8 overlapping stages, then 8 overlapping commits, produced 8 distinct commits
- `fsck` was OK and no `index.lock` was left behind
- every commit was authored `VaultView <vaultview@localhost>`
- the host's Windows git showed the copy clean afterwards

No commits were made in the real vault.

**Test timeout.** One run out of about 13 failed a single test under `bun test`; that test wasn't
captured. Per-test timings showed the 12-way concurrent stage+commit test at about 4 s, against
bun's 5 s default. Both runners now use a 30 s per-test timeout (`bun test --timeout 30000`,
Vitest `testTimeout`). Since then, 3 out of 3 runs have been green on each runner.

### B — Phase 3d UI (done 2026-12-22)

Built as designed in §B0–B10. Routes `/view`, `/editor` and `/diff?path=…&mode=…` sit under a shell
with the top nav, the recent-files sidebar and a slide-out browser. The store is Zustand with file,
editor, git and UI slices. The git panel, the diff mode tabs and the stale notice are driven by the
rules in `lib/git-rules.ts`, and the store checks the same rules before it sends a request.

**Changes beyond the plan's list:**
- `GET /api/vault/file` returns `content`, the raw text. The editor needs it, because frontmatter and
  body can't round-trip. The mtime is read before the text, so a write during the read gives STALE on
  the next save rather than a silent overwrite. The MCP output is unchanged (test added).
- `docker/entrypoint.sh` now also sets `core.fileMode=false` through `GIT_CONFIG_*` env. Found while
  verifying: a global setting loses to the vault's own `.git/config`, and Windows git writes
  `filemode = true` there. In a scratch copy, every tracked file (436) showed as modified inside the
  container. The production checkout (`VAULT_HOST_PATH`) already has `filemode = false`, so production
  wasn't affected. The fix changes no file on disk.
- The root `typecheck` script also runs the frontend typecheck, and `bun run test` includes
  `frontend/src/__tests__/`.

**Results (final code):**

| Check | Result |
|---|---|
| `bun run test` (Bun) | 250 pass, 0 fail (192 backend + 3 new route tests + 55 frontend) |
| `bun run test:node` (Vitest on Node) | 250 pass |
| `bun run typecheck` (backend + frontend) | clean |
| `bun run mcp:smoke` | exit 0, no tool errors |
| `bun run build:frontend` | ok |
| Mutation check | allowing commit from `modified-staged` makes 3 tests fail; restored |
| Docker, scratch copy of the vault, same Dockerfile | 36/36 API checks: raw save keeps CRLF bytes; a stale mtime gives 409 and writes nothing; commit refused for modified and modified-staged; stage → commit → clean; discard refused for untracked; traversal, `.git` and `index.md` refused; SPA routes served; the bundle has the UI |
| Docker, screenshots | `/view`, `/editor` and `/diff` (modified-staged) render correctly |

The real vault was only read. Its commit count stayed at 47, with no test commits. Commits made in
the scratch copy are authored `VaultView <vaultview@localhost>`, the no-identity fallback.

**Not verified in a browser:** the interactive flows (Ctrl+S, the leave-with-unsaved-changes
dialog, the stale modal buttons) are covered by store and markup tests and by the API checks, not by
clicking through them. The screenshots show the static states.

**Known limitations:**
- Frontmatter warnings come only from a save response. `GET /file` doesn't return them, so a file
  that was already non-compliant shows no banner until it is saved.
- A file whose line endings are CRLF on disk while its index blob is LF shows as `modified` with an
  empty diff under `core.autocrlf=true`. That is git's own behavior. It goes away after `git add`,
  as the §A9 phantom note says. It is not in the UI's logic.
- The diff view shows git's `diff --git` and `index` header lines.
- The frontend bundle is about 1.27 MB, mostly highlight.js with every language registered. Limiting
  the languages is a follow-up.

**Deployment:** the running production container (`vaultview-vaultview-1`) still has the pre-3d
image. It takes the new UI after `docker compose up -d --build`. That needs a commit first, so it is
pending your go-ahead.
