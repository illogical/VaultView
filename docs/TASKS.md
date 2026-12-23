# Tasks

A phased, checkable build list for VaultView's MVP. Phases are a starting order, not a hard dependency chain — rearrange freely as work proceeds (e.g. it may make sense to pull Phase 6's skill draft earlier once tool names stabilize, or to interleave Docker setup with Phase 1). Each phase should be independently verifiable before moving on. See `SPECIFICATION.md` for the contracts each phase implements against, and the kickoff handoff (`docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md`) for the decisions behind them.

## Phase 0 — Project scaffolding

- [x] Backend `package.json` (Express ^5.2.1, Zod, tsx, nodemon, vitest) per `ARCHITECTURE.md` §1
- [x] Frontend `package.json` (React ^19.2.8, Vite ^8.2.1, Tailwind v4, marked, highlight.js) — separate package, not an npm workspace
- [x] TypeScript configs: `tsconfig.json` (backend) and `tsconfig.client.json` (frontend), strict mode with `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`
- [x] Root dev-orchestration script (`concurrently` or equivalent) to run backend + frontend together
- [x] Vitest config; `/test/fixtures/` scratch vault directory (small fake vault tree for integration tests, never the real AgentVault)
- [x] `.env.example` (vault workspace path, port, etc.) — via `ConfigService` (`src/config/config.service.ts`), one property per key with a default, overridden by `.env`/env vars on `load()`
- [x] Repo layout matches `ARCHITECTURE.md` §2 (`/src`, `/frontend`, `/docs`, `/scripts`, `/test`) plus `/skills` (new, holds the agent skill from Phase 6)

## Phase 1 — File browser + viewer + git status + compare/diff (integrated)

Per handoff §5 item 1 — build as one feature, not browser-then-status-then-diff.

- [x] `src/services/vault-git.service.ts`: `spawnSync('git', ...)`-based status (`git status --porcelain=v1`) and diff/show (`git diff`, `git show`)
- [x] `src/services/vault-file.service.ts`: read file + parse frontmatter, list folder tree
- [x] `src/routes/vault-files.ts`: `GET /api/vault/tree`, `GET /api/vault/file` (SPECIFICATION.md §4)
- [x] `src/routes/vault-git.ts`: `GET /api/vault/git/status`, `GET /api/vault/git/diff` (SPECIFICATION.md §4)
- [x] Frontend: 3-column file browser (folder → file → breadcrumb) in a slide-out drawer, DevPlanner pattern (`DESIGN.md` §4)
- [x] Frontend: markdown preview pane (marked + custom heading-color renderer + highlight.js), `DESIGN.md` §1 palette
- [x] Frontend: git status dot per file (clean/modified/staged/untracked), paired with a text/tooltip signal per `DESIGN.md` §5 accessibility note
- [x] Frontend: compare/diff view reached per-file from the browser
- [x] Integration tests against `/test/fixtures/` scratch vault: tree listing, file read, status, diff

## Phase 2 — Create/replace REST API + metadata enforcement

- [x] Zod schemas from `SPECIFICATION.md` §3 in a shared module, imported by routes (and later MCP tools)
- [x] `vault-file.service.ts`: implement the create algorithm (`SPECIFICATION.md` §5) — filename/folder derivation, `created`/`updated` derivation, controlled-vocabulary + OKF-status validation, reserved-file protection, path-traversal protection
- [x] `vault-file.service.ts`: implement the replace algorithm (`SPECIFICATION.md` §5) — frontmatter re-parse/re-validation, `updated` overwrite, `created` preservation
- [x] `POST /api/vault/file`, `PUT /api/vault/file` routes wired to the above
- [x] Unit/integration tests against `/test/fixtures/`: valid create, invalid tag rejected, invalid status rejected, reserved-file write rejected, path-traversal attempt rejected, replace of nonexistent path returns 404, replace preserves `created`

## Phase 3 — MCP server

- [x] `src/mcp/tools.ts`: `vault_tree`, `vault_read_file`, `vault_create_file`, `vault_replace_file`, `vault_git_status`, `vault_git_diff` — each calling the same service functions Phase 1/2's REST routes call, no duplicated logic
- [x] Tool descriptions state the metadata-enforcement behavior explicitly (`SPECIFICATION.md` §6)
- [x] Smoke-test via an MCP client (manual or scripted) exercising each tool once against `/test/fixtures/` — `scripts/mcp-smoke-test.ts` (`npm run mcp:smoke`)

> **Plan for 3b, 3c, 3d, the revised Phase 4, and Phase 5:** `docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md`. HomeBase is retired, so the HomeBase adapter phase is dropped.

## Phase 3b — Bun runtime migration

- [x] `bun install` at the root and in `frontend/`; commit `bun.lock`; remove the `package-lock.json` files
- [x] Scripts: `bun --watch src/dev.ts` replaces nodemon + tsx, and `bun scripts/mcp-smoke-test.ts`; `start` fixed to `dist/src/index.js`; `packageManager` and `engines` updated
- [x] `bun run test` (`bun test`, 29/29) and `bun run mcp:smoke` pass with no source changes; `bun run test:node` (Vitest on Node) also passes. Vitest *inside* the Bun runtime (`bun --bun vitest`) fails on Zod interop, so it is not used
- [x] Measure idle and under-load memory, Node vs Bun, and record the numbers in the plan doc
- [x] No Bun-only APIs in `/src` (portability rule, `ARCHITECTURE.md` §1)
- [x] Fixed pre-existing test breakage: restored the missing fixture files (`00-Inbox/2026-01-01_sample-draft.md`, `20-Knowledge/workflows/2026-01-01_sample-workflow.md`) and normalized Vitest's root drive letter (lowercase `c:` cwd on Windows loaded `@vitest/runner` twice)

## Phase 3c — Editor + git write operations (backend)

- [x] Make git calls non-blocking: replace `spawnSync` with async `spawn` in `vault-git.service.ts`, `await`ed through the routes, `/api/health` and `src/mcp/tools.ts` with contracts unchanged (2026-12-22: 22 → 70–79 rps on a scratch copy of the real vault, same 2,000-request/concurrency-20 load)
- [x] `vault-git.service.ts`: single-file stage, unstage, discard and commit; `staged-new` and modified-staged states; staged (HEAD→index) diff. Also: status via `-z -uall` (fixes quoted space/non-ASCII paths and collapsed untracked folders), a doc-11 `trim()` regression test, `--literal-pathspecs`, ref validation, commit author resolution (`VAULT_GIT_AUTHOR_*`), a per-vault write lock plus `index.lock` retry (`test/vault-git.{parser,write}.test.ts`)
- [x] `POST /api/vault/git/{stage,unstage,discard,commit}` routes and Zod schemas (`GitPathInput`, `GitCommitInput`, `GitDiffQuery` with `mode=staged`), shared error mapping (`src/routes/http-errors.ts`: 400/403/404/409/503) (`test/vault-git.routes.test.ts`)
- [x] `PUT /api/vault/file/raw`: lenient save (traversal, `.git`, reserved-file and `.md`-only guards, `frontmatterWarnings[]`, optional `expectedMtimeMs` → 409 `STALE`, keeps the file's CRLF style); `GET /api/vault/file` returns `mtimeMs`; reserved-file check is now case-insensitive (`test/vault-raw-save.test.ts`)
- [x] Tests for all of the above (192 tests, passing under `bun test` and under Vitest on Node); `SPECIFICATION.md` §3, §4 (+ §4.1 error codes, §4.2 state model, §4.3 commit author), §5 (raw save algorithm) and §6 (REST-only surface) updated; `mcp:smoke` now exits non-zero if any tool errors

## Phase 3d — Viewer / Editor / Diff UI (port of DevPlanner Doc Manager)

- [x] Routing for `/view`, `/editor` and `/diff?path=…&mode=…`, plus a top nav (2026-12-22; `frontend/src/router.tsx`, `components/layout/AppShell.tsx`)
- [x] Zustand store (file, git, editor and UI slices) (`frontend/src/store/`)
- [x] Editor: raw text with live preview, unsaved-changes guard (in-app and `beforeunload`), Ctrl+S, frontmatter-warning banner, and STALE recovery (Reload / Overwrite)
- [x] Git panel (stage, unstage, discard, commit), gated by the state rules in `lib/git-rules.ts`, and a diff mode switcher (working vs HEAD, staged vs HEAD)
- [x] Recent-files sidebar
- [x] Frontend tests: `frontend/src/__tests__/` (55 tests: state rules, markdown helpers, store with a fake server, panel markup), run by `bun run test` and `test:node`
- [x] Docker verification against a scratch copy of the vault (36 end-to-end API checks; screenshots of view, editor and diff). Built from the same Dockerfile as production. The real vault was only read.

## Phase 3e — UI polish (bottom browser, diff viewer, typography, Shiki)

Plan: `docs/features/2026-12-22-bottom-browser-diff-markdown-ui.md`.

- [x] File browser as a resizable bottom panel over a bottom bar (breadcrumb, chevron, git state, Diff link). Open state and height persist. Files are listed in multiple columns as date plus title (`lib/vault-filename.ts`) (2026-12-22)
- [x] `GET /api/vault/git/diff?context=full` (REST only) and a JetBrains-style diff viewer: side by side or unified, word-level highlights, folded unchanged runs, F7 / Shift+F7 (`lib/diff-model.ts`, `components/doc/DiffView.tsx`)
- [x] Markdown preview typography on VS Code's scale (heading sizes and weights, lists, task lists, tables), centered column
- [x] Code blocks with Shiki (Dark+, lazy grammars for the 22 languages in DESIGN.md §3), with a language label and Copy button. highlight.js removed
- [x] Tests: diff model, filename parser, highlighter and rendering, `context=full` route (296 tests pass). Checked in Chromium against a scratch vault: view, code blocks, bottom panel drag/persist, diff in both layouts

## Phase 3f — Cobalt2 color theme

Plan: `docs/features/2026-12-22-cobalt2-color-theme.md`.

- [x] Navy-and-yellow palette measured from Matt's VS Code (Cobalt2): `@theme` tokens (`bg-editor`, `bg-titlebar`, `select`, `line`, `accent`) and a navy `gray-*` ramp; active and selected states in yellow; Cobalt2 heading, link, inline-code and blockquote colors; dark scrollbars; Shiki background `#122738`; lighter diff "modified" tint (2026-12-22)
- [x] DESIGN.md §1 and §5 updated (departure from DevPlanner's palette, contrast ratios). 296 tests pass; checked with Playwright screenshots of view, editor, bottom panel and diff

## Phase 3g — Fast file browser in Docker, hidden entries

Plan: `docs/features/2026-12-22-fast-tree-and-hidden-entries.md`.

- [x] Browser shows "Loading…" while the tree loads, and only the error if it fails (it used to show "No subfolders / No files" for ~3 s) (2026-12-22)
- [x] Container git settings `core.checkStat=minimal` and `core.trustctime=false` in `docker/entrypoint.sh`: whole-vault status 2.7 s → 1.5 s; container status still matches the host
- [x] `GET /api/vault/tree?gitStatus=false`: tree in ~0.4 s; the browser adds dots from `GET /api/vault/git/status` afterwards (no dot while pending, "Git status unavailable" if it fails). Overlapping whole-vault status calls share one git process. Browser requests abort on unmount (StrictMode double-mounts made Chrome queue a second identical status request: dots at 3.3 s → 1.8 s)
- [x] Hidden (dot) files and folders are left out of the REST tree; MCP `vault_tree` still lists them. A settings toggle for hidden files is a possible later feature
- [x] Tests: tree query, hidden entries, shared status, browser loading/error/pending states (308 pass)

## Phase 3h — Code-file viewing (planned, not started)

Plan: `docs/features/2026-12-22-code-file-viewing.md`. Build after Matt approves the plan.

- [ ] REST tree lists text files that have a Shiki grammar (json, ts, js, yaml, …), not only `.md`
- [ ] `GET /api/vault/file` returns raw content for non-markdown files (no frontmatter parse), with a size cap and a binary check
- [ ] View page: whole-file `CodeView` (Shiki, line numbers) for non-markdown files; Edit hidden (view-only)
- [ ] Tests and SPECIFICATION.md

## Phase 3i — Folder column chain, cached tree, loading states

Plan: `docs/features/2026-12-22-folder-column-chain-and-tree-cache.md`.

- [x] Column chain: root always open, a column per path level with subfolders, files last; "Up" and "No subfolders" removed; file counts and `›` on folder rows (2026-12-22)
- [x] `planColumns` (`lib/column-layout.ts`): natural width → shrink to 10rem → middle ancestors to rails (shallowest first, click to reopen) → sideways scroll with the root pinned
- [x] Breadcrumb: chevrons, current folder highlighted, "…" menu past 4 levels
- [x] `browser-slice.ts`: tree and scan cached in the store and localStorage; stale-while-revalidate on open, Refresh and window focus (10 s throttle, shared request); unchanged answers change nothing; failed refresh keeps the cache with "Couldn't refresh"
- [x] Skeleton with shimmer on first load only; delayed indeterminate bar while revalidating; pending dot ring with fade; column and row fade-ins; all off under reduced motion
- [x] Tests: layout, cache slice, chain/rails/skeleton static renders (327 pass). Checked in Chromium at 2484/1400/1000/900/700 px, reopen and reload (no skeleton), reduced motion

## Phase 3j — Diff viewer test coverage

Plan: `docs/features/2026-12-22-diff-viewer-test-coverage.md`.

- [x] Golden real-git corpus: 17 cases in `test/setup/diff-fixtures.ts` (insert above an edit, moves, scattered edits, whitespace, EOF newline either way, new/deleted/emptied files, frontmatter and tables, unicode and tabs, diff-syntax lookalikes, a long line, `.ts` and `.json`). Generated with the real `getGitDiff` by `bun run fixtures:diff` into `test/fixtures/diffs/`; `test/diff-fixtures.test.ts` fails if git or the flags drift (2026-12-22)
- [x] Model invariants over every case (`diff-model.corpus.test.ts`): the columns rebuild both files, contiguous line numbers and blocks, segments, unified view, gaps, fold coverage; a 20,000-line diff under budget. New parser cases: hunk section text, mode-only/rename, multi-file
- [x] Component tests with happy-dom + Testing Library (`diff-view.test.tsx`, setup in `__tests__/support/dom.ts`): both layouts draw both files for every case, counts, word highlights, filler, F7/Shift+F7 and the arrow buttons, folds and gaps, collapse toggle, reset on a new diff
- [x] Playwright (`bun run test:e2e`, `e2e/`): scratch vault on ports 17190/4190, side-by-side cells line up (wrapped lines, filler), F7 scrolling, fold and persisted collapse, staged/working tabs, screenshots of both layouts
- [x] Fixes the tests found: opened folds leaked between layouts (now kept per layout); F7 did nothing while the Collapse checkbox had focus (only text fields swallow it now); multi-file diffs sized the second file's first gap from the first file
- [x] Lines in a modified block pair by similarity, not position (was an `it.todo`; plan: `docs/features/2026-12-22-similarity-line-pairing.md`). A weighted LCS over word-overlap scores (threshold 0.5) picks non-crossing pairs. Lines between those pairs pair by position, and only the surplus gets filler. Blocks over 50×50 lines fall back to positional pairing. `code-ts-refactor` now shows `loadConfig` beside `readConfig`; its two screenshot baselines are updated (2026-12-22)

## Phase 3k — Keyboard shortcuts (file browser first)

Plan: `docs/features/2026-12-22-keyboard-shortcuts.md`.

- [x] `lib/browser-keys.ts` (pure): ↑/↓ open folders as they move (Finder), ← / → move focus between panes only, Home/End, Enter opens; `cursorFor` re-places the cursor after the chain changes (2026-12-22)
- [x] `lib/shortcuts.ts` (pure): one `SHORTCUTS` table for the listener and the overlay; Ctrl/⌘+B, Alt/⌥+1/2/3 (by `code`), `?` (not while typing); Ctrl/⌘+K and Ctrl/⌘+P left free for search
- [x] Browser: roving tabindex across the chain, `focus-ring` utility, rails expand when the cursor enters them, files in top-to-bottom CSS columns
- [x] App: `useAppShortcuts` in `AppShell`; Ctrl/⌘+B opens/focuses/closes, with focus returned on close; key hints in the nav and Files tooltips
- [x] `ShortcutsOverlay` ("?" or the bottom bar's ? button); Escape closes the overlay, then the breadcrumb menu (now a capture-phase listener, so it no longer closes the panel), then the panel
- [x] Tests: 42 unit, 11 DOM (`browser-keyboard.test.tsx`), 7 Playwright (`e2e/keyboard.spec.ts`); `support/dom.ts` `ensureDom()` and `support/screen.ts` so several DOM test files can share one process. 590 unit and 17 e2e tests pass; checked against the real vault (read-only) at 1600 and 760 px

## Phase 3l — Search palette and usage ranking (done 2026-12-22)

Plan: `docs/features/2026-12-22-search-palette-and-usage-ranking.md` (approved 2026-12-22). In brief: a fuzzy palette on Ctrl/⌘+K (files only on Ctrl/⌘+P) with `>` commands, results grouped by top-level folder (99-Archive last), and a preview pane. Ranking uses use that shows intent (an edit counts as three views, halving every 14 days), plus a boost for recently modified files. Usage is stored in `bun:sqlite` under DATA_DIR, never in the vault.

Stage A (new files):
- [x] Plan doc
- [x] Mtime measurement in the container: a stat in the walk costs about 700 ms for 401 files; parallel async stats after the walk cost about 90 ms. So `mtimeMs` goes on the REST tree's file nodes.
- [x] `lib/fuzzy.ts`, `frecency.ts`, `file-icons.ts`, `palette-model.ts`, `usage-intent.ts`, `vaultFilenameDisplay`, with unit tests
- [x] `src/services/usage.service.ts` (WAL, `usage` + `events`, 5-minute merge, 90-day prune), `src/routes/usage.ts`, `src/schemas/usage.schemas.ts`, `src/types/bun-sqlite.d.ts`, with tests (they skip under Node/vitest)

Stage B (shared files):
- [x] `ConfigService.dataDir` (`DATA_DIR`), refused inside the vault; router mounted at `/api/usage`
- [x] REST tree file nodes carry `mtimeMs`
- [x] Shortcuts table: Mod+K / Mod+P and a "Search palette" group
- [x] Compose `vaultview-data:/data` volume, `.gitignore` `data/`, e2e temp `DATA_DIR`
- [x] Usage slice (load, record, reset, visit intent) and the palette state
- [x] `SearchPalette` (results, preview, actions menu), `FileIcon`
- [x] Wiring: app shortcuts, usage tracking in `AppShell`, Recent `via`, edit on save, BottomBar search hint
- [x] DOM tests and e2e specs
- [x] Docs: SPECIFICATION §4.5, ARCHITECTURE, DESIGN, README
- [x] BottomBar breadcrumb wrapping at narrow widths (separate small fix): one line at any width, folders truncate first
- [x] Extras: the tree shows before the git scan (`browser-slice.ts`), and a folder-path tier in the fuzzy matcher. Tests: `bun run test` 678 pass, `bun run test:e2e` 22 pass. Results are in the plan doc

Later: a Recent/Frequent toggle in the sidebar; a frontmatter/tag index for `#tag` search; file icons in the browser's file column; usage following renames.

## Phase 3m — Reveal the open file in the browser, and in-app links (parked)

Design B in `docs/plans/2026-12-22-direction-after-agent-pr-workflow.md`. Parked until the GitHub-only review trial described there decides whether VaultView stays.

- [ ] Opening the browser (Files button, Ctrl/⌘+B, chevron) shows the open file's folder with the file selected and scrolled into view, even after browsing elsewhere or opening the file from a link, the palette or Recent
- [ ] "Show open file" button in the browser header (and Ctrl/⌘+Shift+E) reveals and focuses the open file; the palette's reveal uses the same store action
- [ ] Relative links between notes in the preview open in VaultView (`/view?path=…`), with `#heading` anchors; external links open in a new tab; a link to a missing note says so
- [ ] Tests (store, link resolution, DOM, e2e) and docs

## Phase 3n — Review agent pull requests (parked)

Design C in `docs/plans/2026-12-22-direction-after-agent-pr-workflow.md`. Build only if the trial shows that reviewing PRs on GitHub is a real problem.

- [ ] Backend: GitHub list via GraphQL (token in `.env`, read-only), a bare mirror under `DATA_DIR` fetched on demand, PR file list, full-context diffs and file contents from the mirror
- [ ] `/pulls` page: PR list (newest first, Open/Merged/All), PR header, file list, Diff/Preview per file, keyboard switching between PRs and files, deep links
- [ ] Open-PR count on the nav tab, refreshed on focus
- [ ] Tests and SPECIFICATION.md

## Phase 4 — Docker dev/prod setup

- [x] 3-stage `Dockerfile` (`build`/`dev`/`runtime`) on `oven/bun`, per `ARCHITECTURE.md` §3; runtime image includes `git` and a `/api/health` HEALTHCHECK
- [x] ~~`docker-compose.dev.yml`~~ → **one dev-mode instance** in `docker-compose.yml` (decided 2026-12-22; plan: `docs/features/2026-12-22-single-docker-dev-instance.md`). It has a bind-mounted repo, named `node_modules` volumes, a nodemon `--legacy-watch` backend (`bun --watch` missed bind-mount changes), and a polling Vite frontend on 17114 proxying `/api` to Express on 4000
- [x] Container-only git settings in `docker/entrypoint.sh`: `safe.directory`, `core.fileMode false`, `core.autocrlf true` (the vault is a CRLF Windows checkout; verified container `git status` matches the host: clean). 2026-12-22: `core.fileMode=false` is also set through `GIT_CONFIG_*` env, because a global setting loses to a vault's own `.git/config`, and Windows git writes `filemode = true` there. Without it every tracked file showed as modified (436 of 436 in a scratch-copy test).
- [x] `docker-compose.yml`: `restart: unless-stopped`. It was the `runtime` image until 2026-12-22 and is now the `dev` stage (see above); the `runtime` stage stays in the Dockerfile, unused
- [x] Mount the vault read-write at `/vault` from `VAULT_HOST_PATH` (set in `.env`)
- [ ] Mount host SSH agent/keys read-only, only needed once fetch/pull/remote compare lands (`safe.directory` is already done in the entrypoint)
- [x] Manual verification (2026-12-22): `docker compose up -d --build` → healthy. A frontend edit made on the host was served by Vite at once, and a backend edit restarted the server. `git status` in the container matches the host for the vault (both clean). The tailnet Host header is accepted, an unknown one gets 403, and the live-update websocket upgrades

## Phase 5 — Standalone Tailscale Service (replaces the retired HomeBase adapter)

- [x] Compose publishes the app on loopback only: `127.0.0.1:17114` since 2026-12-22 (was 17108)
- [x] On the `tag:dev-service-host` host: define `svc:vault` (tcp:443) in the admin console, then `tailscale serve --service=svc:vault --https=443 http://127.0.0.1:17108` (tiny-tower, 2026-12-22); repointed to `http://127.0.0.1:17114` the same day
- [x] Production server serves the built frontend as a SPA from the same Express app (`FRONTEND_DIST`; unknown `/api/*` stays JSON 404)
- [x] Health endpoint (vault reachable, `git` usable; 503 `degraded` otherwise) for the container healthcheck
- [x] Tailnet policy file updated (`grants`, `autoApprovers.services`) and returned to Matt to apply
- [x] Manual verification: open `https://vault.<tailnet>.ts.net/view?path=…` from another tailnet device
- [ ] Survive reboots: enable Docker Desktop "Start when you sign in" and Tailscale "Run unattended" on tiny-tower (see README "Deploying")
- [ ] Follow-up: point DevPlanner `ARTIFACT_BASE_URL` and the agent/Scribe links at the new host

## Phase 6 — Agent skill(s) (deferred 2026-12-22)

> **Deferred, not dropped.** Agents now write to AgentVault through GitHub PRs, guided by AgentVault's own Vault Keeper skill. The proposal is in AgentVault PR #11 (`10-Projects/agentvault/…-vaultkeeper-github-pr-workflow.md`). So the MCP server and this skill have no current user. The MCP code stays as it is, with tests and `mcp:smoke` still passing, but nothing new is added to it. Whether VaultView itself is still needed is open; see `docs/plans/2026-12-22-direction-after-agent-pr-workflow.md`. Pick this up again only if an agent without filesystem or GitHub access needs to write to the vault.

- [ ] `/skills/vaultview-writer/SKILL.md` drafted (done alongside `SPECIFICATION.md` — see repo)
- [ ] Once Phases 2–3 land and REST/MCP tool names or schemas are final, re-read the skill and correct any drift from `SPECIFICATION.md` §8's contract
- [ ] Verify the skill's guidance (search-before-create, tag vocabulary, template selection, promotion-stage defaults) produces a correct `vault_create_file` call when exercised manually against `/test/fixtures/`

## Not yet scheduled / explicitly deferred

- WebSocket-based live tree/status updates — Phase 2+ intent, not MVP (`ARCHITECTURE.md` §6)
- Diff/patch-based editing — revisit only if full-replace proves insufficient
- LMApi/Ollama-driven auto-tagging — Phase 2+ intent, not MVP
- ~~Registering VaultView in HomeBase's `config/homebase.json`~~ — dropped; HomeBase is retired (2026-12-21)
