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

## Phase 4 — Docker dev/prod setup

- [ ] 3-stage `Dockerfile` (`build`/`dev`/`runtime`) per `ARCHITECTURE.md` §3
- [ ] `docker-compose.dev.yml`: bind-mounted repo, named `node_modules` volume, nodemon (`--legacy-watch`) backend, Vite (`CHOKIDAR_USEPOLLING=true`) frontend
- [ ] `docker-compose.yml`: production, `runtime` stage image, no bind mounts
- [ ] Mount AgentVault path as a workspace volume (read-write), analogous to DevPlanner's `DEVPLANNER_WORKSPACE`
- [ ] Mount host SSH agent/keys read-only; container entrypoint runs `git config --global --add safe.directory <mounted-repo-path>` before any git command (handoff §3, §7)
- [ ] Manual verification: `docker compose -f docker-compose.dev.yml up`, confirm hot reload on both backend and frontend, confirm `git status`/`git diff` work inside the container against the mounted vault

## Phase 5 — HomeBase adapter

- [ ] Adapter module implementing `CreateHostedApplication` per `SPECIFICATION.md` §7 — `router` (the Phase 1–3 Express router), `staticAssets` (built frontend, SPA fallback), `getStatus()`, optional `initialize()`/`getActiveWork()`
- [ ] `getStatus()` reports `"ready"` once vault path is reachable and `git` is usable, `"degraded"` otherwise
- [ ] Manual verification: build the adapter, confirm it loads under a local HomeBase `ApplicationHost` instance (or the HomeBase test fixture pattern) without errors

## Phase 6 — Agent skill(s)

- [ ] `/skills/vaultview-writer/SKILL.md` drafted (done alongside `SPECIFICATION.md` — see repo)
- [ ] Once Phases 2–3 land and REST/MCP tool names or schemas are final, re-read the skill and correct any drift from `SPECIFICATION.md` §8's contract
- [ ] Verify the skill's guidance (search-before-create, tag vocabulary, template selection, promotion-stage defaults) produces a correct `vault_create_file` call when exercised manually against `/test/fixtures/`

## Not yet scheduled / explicitly deferred

- WebSocket-based live tree/status updates — Phase 2+ intent, not MVP (`ARCHITECTURE.md` §6)
- Diff/patch-based editing — revisit only if full-replace proves insufficient
- LMApi/Ollama-driven auto-tagging — Phase 2+ intent, not MVP
- Registering VaultView in HomeBase's `config/homebase.json` — manual follow-up on Matt's side, not a checklist item here
