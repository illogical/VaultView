# Handoff: VaultView kickoff

Status: Proposed
Date: 2026-08-23
Author: Matt (via Claude Code planning session)
Audience: a fresh coding-assistant session starting implementation

## 1. Why this project exists

You maintain a private Obsidian vault, **AgentVault** (`C:\Drive\AgentVault`, git-tracked), where you and various LLM agents want to read, create, and update markdown documents — plans, research notes, status reports — in the correct location with correct metadata. Right now that requires a human (or agent) to know the vault's folder conventions and hand-write frontmatter. **VaultView** removes that friction: a small web app + API + MCP server dedicated to "let me (or an agent) create/browse/edit vault documents easily, and view them over Tailnet."

VaultView is a new sibling project alongside your other HomeBase-managed apps (DevPlanner, LMApi, MemoryAPI, LMEval). It borrows two things directly:

- **HomeBase**'s project conventions, Docker dev/prod pattern, sibling-app registration, and Tailnet exposure model.
- **DevPlanner**'s SourceManager feature (file browser + markdown viewer + git status) — same look, same behavior, but pointed at AgentVault instead of a DevPlanner board, and with no DevPlanner board/card coupling.

It does **not** reinvent AgentVault's metadata rules — those already exist and are good. See §4.

Read `../../ARCHITECTURE.md` and `../../DESIGN.md` (siblings of this handoff, one level up) before writing any code — they capture the technical and visual standards this project must follow, and are meant to double as templates for future sibling projects too.

## 2. Goal (MVP)

A working VaultView instance that lets you:
1. Browse the AgentVault folder tree and preview any markdown file (rendered, DevPlanner-style), with git status (clean/modified/staged/untracked) per file **and a compare/diff view** against the last commit or a chosen ref — file browser, viewer, status, and compare are one integrated feature, not separable phases (see §5).
2. Create a new markdown file, or replace an existing one's full content, via REST API — with the server enforcing AgentVault's existing frontmatter/metadata standard (not inventing a new one).
3. Do the same create/replace/browse operations via an **MCP server**, so agents (like the one you're talking to right now) can do this natively as tool calls instead of raw HTTP.
4. View the result over your existing Tailnet, the same way HomeBase's dashboard is exposed today — via a **HomeBase adapter** that registers VaultView as a hosted sibling app (see §5.6), not a standalone Tailscale Serve config of its own.

## 3. Explicit decisions already made — do not re-decide these

| Question | Decision | Why |
|---|---|---|
| Schema/validation library | **Zod**, not Pydantic | Pydantic v2 is Python-only. Zod is TypeScript-native, already used by DevPlanner's backend and fits the MCP TypeScript SDK idiomatically. |
| Editing existing files | **Full-file create-or-replace only** (no diff/patch) | LLMs reliably regenerate a whole document; line-numbered patches are error-prone for LLM output. Revisit patch/diff support only if full-replace proves insufficient. |
| MCP server | **Included in MVP**, not deferred | It should be a thin tool layer over the same service functions the REST routes call — not a second implementation. Low incremental cost, and it's the most direct way for agents to use VaultView. |
| Git credentials in Docker | **Mount host SSH agent/keys read-only** + set `git config --global --add safe.directory <mounted-repo-path>` in the container entrypoint | Local `git status` needs no auth; `fetch`/`pull`/ahead-behind checks and the compare view do. This is also the most likely root cause of DevPlanner's current Docker git-status bug (no SSH/`.gitconfig` mounted in its Dockerfile, and no `safe.directory` set for a bind-mounted repo owned by a different UID) — worth fixing there too, but that fix is out of scope for this project. |
| WebSockets | **Deferred to Phase 2** | Not needed for file CRUD or a first-pass file tree; only useful later for live status/tree updates. Poll or reload for MVP. |
| LMApi-based auto-tagging/categorization | **Explicitly out of scope for MVP** | Noted as a real Phase-2+ intent (using your LMApi Ollama gateway to auto-tag/categorize new documents), but not required to ship a useful MVP. |

## 4. Metadata standard: use what already exists, don't invent a new one

AgentVault already has a documented, in-use metadata and lifecycle standard:

**`C:\Drive\AgentVault\20-Knowledge\workflows\2026-04-12_artifact-lifecycle-and-templates.md`**

Key points VaultView must implement/enforce, not reinvent:
- Every concept `.md` file needs parseable YAML frontmatter with a non-empty `type`, plus `title`, one-sentence `description`, 2–5 tags from the **controlled vocabulary** listed in that doc, `created`/`updated` (ISO dates), an OKF `status` (`draft`/`stable`/`deprecated`), and `owner`.
- Optional families: `vault_status`, `sources`, `generated` (agent-authored artifacts should honestly record `by`/`at`), `verified`, `stale_after`.
- Timestamp-first filenames: `YYYY-MM-DD_slug.md` (or `YYYY-MM-DD_HH-MM-SS_SLUG.md` for inbox/daily/ideas).
- Folder routing / promotion targets: `00-Inbox/` for drafts, `10-Projects/{project}/`, `20-Knowledge/{instructions|software|workflows}/`, `30-Ideas/{topic}/`, `99-Archive/` for superseded content.
- `index.md` and `log.md` are reserved navigation files — never overwrite them via the generic create/replace API.
- Three ready-made body templates exist in that doc (Implementation Plan, Research Notes, Summary/Status Report) — VaultView's "create" flow should be able to offer these as starting bodies.

**Practical implication for the API/MCP design**: the "create file" operation should take `type`, `title`, `description`, `tags`, and body content as primary inputs, then derive `created`/`updated`/filename/target-folder automatically (with an optional explicit-path override), rather than asking the caller to hand-write frontmatter and pick a path. This is the single biggest usability win for agents over "just give me a raw file write."

## 5. Feature list to build (in rough phase order — refine into `TASKS.md`)

1. **File browser + markdown viewer + git status + compare/diff view — one integrated feature.** Clone from DevPlanner's SourceManager (see §6 for exact files), pointed at a configurable vault root (`C:\Drive\AgentVault` locally, a mounted workspace path in Docker). This is not "browser first, git status later" — DevPlanner's `FileColumn.tsx` already renders the status dot inline per file, and the compare/diff view is reached from the same browser. Build them together so the file list is never shown without status, and status is never shown without a way to open the diff:
   - Read-only file browser (3-column: folder → file → breadcrumb) + rendered markdown preview.
   - Git status dot per file (clean/modified/staged/untracked), sourced from local `git status --porcelain=v1` (no auth needed).
   - **Compare/diff view**, reached per-file from the browser, showing the working tree (or a chosen ref) against HEAD — cloned in *pattern* (not code — DevPlanner is a separate private repo) from `git.service.ts`'s diff/show handling and `vault-git.ts`'s `GET diff`/`GET show` routes. Diff/compare and any fetch/pull needs the SSH-mounted credentials from §3.
2. **REST API**: create file, replace file (full content), read file, list folder, git status, git diff/show. Enforce the metadata standard from §4 on create.
3. **MCP server**: same operations as MCP tools, Zod-validated inputs/outputs, built on the same service layer as the REST routes (do not duplicate logic).
4. **Docker dev/prod setup + Tailnet exposure**, following HomeBase's pattern (§7).
5. **HomeBase adapter** (see §5.6): the actual mechanism by which VaultView becomes reachable via Tailnet — implement this rather than configuring a separate Tailscale Serve entry.

### 5.6 HomeBase adapter (in scope for this project, not a follow-up)

HomeBase hosts sibling apps through a small adapter contract, not by proxying to an independently-run server. VaultView must ship an adapter module so HomeBase's `ApplicationHost` can load and mount it in-process. Concretely (from `c:\LocalDev\Projects\HomeBase\src\contracts\hostedApplication.ts`):

- Export a **default factory function** matching `CreateHostedApplication`: `(options: HostedApplicationOptions) => HostedApplication`.
- `options` gives the adapter `applicationId`, `repositoryRoot`, `basePath` (e.g. `/vaultview/`), `hostOrigin`, `dataPath`, `config` (from `adapterConfig` in the registry entry — this is where the AgentVault workspace path and any git-auth settings should be passed through), and a structured `logger`.
- The returned `HostedApplication` should provide:
  - `contractVersion: HOSTED_CONTRACT_VERSION`
  - `router: express.Router` — VaultView's REST API mounted under `basePath`
  - `staticAssets: { directory, spaFallback: true }` — the built Vite frontend, served as an SPA
  - `getStatus(): Promise<HostedApplicationStatus>` — required; report `"ready"` once the vault path is reachable and git is usable, `"degraded"` otherwise (e.g. vault mount missing, git auth broken)
  - optionally `initialize()` for startup checks (verify the vault path exists, verify `git` is on PATH)
  - optionally `getActiveWork()` if useful for HomeBase's dashboard (e.g. "writing a file")
- A representative minimal example already exists in HomeBase's own test fixtures: `c:\LocalDev\Projects\HomeBase\test\fixtures\adapters\routes\index.ts` — read it directly as the shape to follow, adapted to serve VaultView's real router instead of a fixture.
- This adapter is what makes `docs/SPECIFICATION.md`'s REST routes reachable at `https://home.<tailnet>.ts.net/vaultview/...` — there is no separate Tailscale Serve configuration for VaultView; it rides on HomeBase's existing single exposed port and adapter-mount routing.
- The `config/homebase.json` registry entry itself (`id`, `repoPath`, `adapterPath` pointing at the built adapter module, `enabled`, `adapterConfig`) is still added on the HomeBase side after VaultView exists and builds successfully — see §8. Building the adapter module is this project's job; wiring the registry entry is Matt's manual follow-up, since `config/homebase.json` is a git-ignored operational file.

## 6. Reference files to open directly (from this session's exploration)

**DevPlanner** (`c:\LocalDev\Projects\DevPlanner`) — clone the look/behavior, not the code verbatim (rewrite for VaultView's own domain):
- `frontend/src/components/doc/FileBrowserDrawer.tsx` — slide-out drawer housing the browser
- `frontend/src/components/doc/FileBrowserColumns.tsx` — 3-column layout coordinator
- `frontend/src/components/doc/FolderColumn.tsx`, `FileColumn.tsx`, `FileBreadcrumb.tsx`
- `frontend/src/components/doc/MarkdownPreview.tsx` — markdown rendering with custom heading colors
- `frontend/src/components/doc/GitStatusDot.tsx` — status badge component
- `src/services/git.service.ts` — `spawnSync('git', …)` based status/diff/commit service
- `src/routes/vault-git.ts` — REST route shapes for git operations (status, statuses, stage, unstage, discard, commit, diff, show)
- `frontend/tailwind.config.ts`, `frontend/src/index.css` — palette (fully captured in `../../DESIGN.md`)
- `frontend/package.json` / root `package.json` — dependency versions (marked, highlight.js, zustand, framer-motion, @dnd-kit if any drag/drop is wanted later)

**HomeBase** (`c:\LocalDev\Projects\HomeBase`):
- `src/contracts/hostedApplication.ts` — the adapter contract VaultView's adapter module must implement (§5.6)
- `test/fixtures/adapters/routes/index.ts` — minimal working adapter example to model VaultView's real adapter on
- `src/services/ApplicationHost.ts` — how HomeBase loads, initializes, and calls an adapter (useful if `getStatus()`/`initialize()` behavior is unclear)
- `Dockerfile` (3 stages: build/dev/runtime), `docker-compose.yml`, `docker-compose.dev.yml`
- `scripts/installSiblingDeps.mjs` — sibling dependency install pattern
- `config/homebase.example.json` — registry entry shape (`id`, `repoPath`, `adapterPath`, `enabled`, `adapterConfig`) — VaultView builds the adapter module this entry points at; the entry itself is added to `config/homebase.json` as a manual follow-up (see §8)
- `docs/SPECIFICATION.md`, `docs/plans/*.md` — structural example for VaultView's own `SPECIFICATION.md` and phase-plan docs
- `README.md` — Tailnet access model (host-based Tailscale Serve, loopback-only container port, single exposed port shared by all adapter-mounted sibling apps)

**AgentVault** (`C:\Drive\AgentVault`):
- `20-Knowledge/workflows/2026-04-12_artifact-lifecycle-and-templates.md` — the metadata/lifecycle standard (§4)
- Folder layout: `00-Inbox/`, `05-Daily/`, `06-Weekly/`, `10-Projects/`, `20-Knowledge/`, `30-Ideas/`, `40-Prompts/`, `99-Archive/`

## 7. Docker / dev-loop expectations

Follow HomeBase's proven pattern exactly (don't reinvent):
- 3-stage Dockerfile: `build`, `dev` (no bundling, runs `npm ci` + watchers), `runtime` (production bundle).
- `docker-compose.dev.yml`: bind-mount the repo, named volume for `node_modules`, backend via `nodemon --legacy-watch --watch src --ext ts,json --exec 'node --import tsx src/dev.ts'`, frontend via Vite with `CHOKIDAR_USEPOLLING=true` — both needed for reliable file-watching under Windows Docker Desktop.
- Mount the AgentVault path as a workspace volume (read-write), analogous to `DEVPLANNER_WORKSPACE` in DevPlanner's compose file.
- Mount SSH credentials read-only per §3's decision; set `safe.directory` in the container entrypoint before any git command runs.

## 8. Explicitly out of scope for this handoff / follow-ups for you (Matt), not the coding assistant

- Registering VaultView in HomeBase's `config/homebase.json` (operational file, git-ignored — you'll add this once VaultView exists and runs).
- Fixing DevPlanner's own Docker git-auth bug (diagnosed in §3, but that's DevPlanner's repo, not this one).
- LMApi-based auto-tagging/categorization (Phase 2+ intent, not MVP).
- Diff/patch-based editing (revisit only if full-replace proves insufficient in practice).

## 9. Immediate next step for the coding assistant picking this up

1. Read this handoff, `../../ARCHITECTURE.md`, and `../../DESIGN.md` in full.
2. Draft `/docs/SPECIFICATION.md` (REST route contracts, MCP tool schemas in Zod, the file-routing/metadata-derivation rules from §4, the adapter contract from §5.6) and `/docs/TASKS.md` (a phased, verifiable checklist — e.g. Phase 1: browser + viewer + git status + compare/diff as one integrated feature, Phase 2: create/replace API, Phase 3: MCP server, Phase 4: Docker dev/prod setup, Phase 5: HomeBase adapter) before writing implementation code.
3. Use AgentVault's own "Implementation Plan" template (in the lifecycle doc, §4) as the structural pattern for any subsequent phase-specific plan docs, and HomeBase's `docs/plans/YYYY-MM-DD-title.md` convention for filenames.
