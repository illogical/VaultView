# Architecture

This document has two audiences: it defines **VaultView's** architecture concretely, and it doubles as a **standard for future sibling projects** — copy and adapt it rather than starting from a blank page. Sections marked *(standard)* apply to any new sibling project; sections marked *(VaultView-specific)* apply to this project only.

> **2026-12-21 change:** HomeBase is being retired. VaultView now runs on **Bun** and ships as a **standalone Docker container exposed as a Tailscale Service** instead of as a HomeBase adapter. See `docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md` for the reasoning.

## 1. Tech baseline *(standard)*

Use these versions unless there's a specific reason to diverge:

| Concern | Choice |
|---|---|
| Runtime | Bun (latest 1.x). Source stays Node-compatible: no Bun-only APIs (`Bun.serve`, `Bun.file`, `bun:sqlite`, `Bun.$`) in `/src`, so moving back to Node stays cheap |
| Package manager | Bun (with committed `bun.lock`) |
| Language | TypeScript ^7.0.2, strict mode (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`) |
| Backend framework | Express ^5.2.1 |
| Frontend framework | React ^19.2.8 + Vite ^8.2.1 |
| Client routing and state | react-router-dom ^7 (data router, for `useBlocker`) and Zustand ^5. The same versions as DevPlanner's Doc Manager (decision in the 2026-12-21 plan, §B1) |
| Schema/validation | Zod (latest 4.x) — used for both REST request/response shapes and MCP tool schemas |
| Testing | Tests written against the Vitest ^4.1.10 API (+ @testing-library/{react,dom}). `bun test` runs them by default; `vitest run` on Node is kept as the portability check (`test:node`). Both run the same files, so this is one test API, not two |
| Styling | Tailwind CSS v4.x, utility-first, no component library (see `DESIGN.md`) |

Do not introduce a second validation library, a second CSS approach, or a second test runner without a documented reason — consistency across sibling projects is the point.

## 2. Repo layout *(standard)*

```
/src            Express backend (TypeScript): routes, services, mcp/, config, contracts
/frontend       Vite + React frontend (separate package.json, own tsconfig.client.json)
/docs           SPECIFICATION.md, ARCHITECTURE.md (this file), DESIGN.md, TASKS.md, CHANGELOG.md, plans/, features/
/scripts        Dev/build/install helper scripts
/test           Vitest integration tests + fixtures
Dockerfile
docker-compose.yml
docker-compose.dev.yml
.env.example
```

Backend and frontend are separate `package.json`s (not npm workspaces), matching both HomeBase and DevPlanner — root scripts orchestrate both via `concurrently` or equivalent for local dev.

## 3. Docker dev/prod pattern *(standard)*

Three-stage `Dockerfile`:
Base image: `oven/bun`.
- **`build`**: `bun install --frozen-lockfile`, compile backend (`tsc`) and frontend (`vite build`) into `dist/`.
- **`dev`**: `bun install --frozen-lockfile` only, no bundling — source is bind-mounted at runtime, watchers do the compiling.
- **`runtime`**: `bun install --frozen-lockfile --production`, copies the `build` stage's `dist/`, no dev tooling.

A project chooses one of two compose setups:
- **A prod/dev pair** (e.g. MemoryApi): `docker-compose.yml` runs the `runtime` image (rebuild to deploy, no bind mounts), with a dev-mode instance beside it on its own port.
- **One dev-mode instance** for simple, non-critical apps. **VaultView does this** (decided 2026-12-22): `docker-compose.yml` runs the `dev` stage, so every saved change is live without a rebuild. The `runtime` stage stays in the Dockerfile for a frozen build if one is ever wanted.

A dev-mode instance:
- Bind-mounts the full repo (`.:/app`), with **named volumes** over each `node_modules` (root and `frontend/`), so the Linux dependencies stay apart from the host's Windows ones. The container command runs `bun install --frozen-lockfile` for both before starting (a no-op when nothing changed), so a dependency change needs a restart, not a rebuild.
- Backend hot reload: `nodemon --legacy-watch --watch src --ext ts,json --exec 'bun src/dev.ts'` (`bun run dev:backend:poll`). `bun --watch` was tried first and never saw changes through the Windows bind mount (verified 2026-12-22). On the host itself, `bun run dev` keeps `bun --watch`.
- Frontend hot reload: Vite's dev server with polling (`VITE_USE_POLLING=true` → `server.watch.usePolling`).
- Both poll because native filesystem events don't cross Windows Docker Desktop's bind-mount layer.
- **One published port**: Vite's dev server, which proxies `/api` to the backend inside the same container. VaultView: Vite on **17114**; Express on 4000, which isn't published. The health check goes through the proxy, so it covers both servers.
- **App state outside the vault**: a named volume `vaultview-data:/data` (`DATA_DIR=/data`) holds VaultView's own data (the search palette's `usage.sqlite`). It is not under the repo bind mount, so it never lands in the checkout; on the host, `DATA_DIR` defaults to `./data` (gitignored).
- Vite's `allowedHosts` accepts `localhost`, `127.0.0.1` and the generic `.ts.net` suffix, plus names in `VAULTVIEW_ALLOWED_HOSTS` (`.env`). No tailnet name is committed. Vite's live-update websocket reuses the page's host and port, so it works through `tailscale serve` on 443 with no extra config.

## 4. Tailnet exposure *(standard)*

Each app is its own Docker Compose project. Tailscale runs on the **host**, not in a container, which matches every other service on the tailnet. HomeBase is not involved.
- The app container publishes its port to **loopback only** (VaultView: `127.0.0.1:17114`; 17108 was retired on 2026-12-22), never to the LAN.
- The host is tagged `tag:dev-service-host` and advertises a **Tailscale Service** with `tailscale serve --service=svc:<app> --https=443 http://127.0.0.1:<port>`. VaultView is `svc:vault`, reachable at `vault.<tailnet>.ts.net`.
- Access control lives in the tailnet policy file: a `grants` entry for who may reach `svc:<app>` on 443, and an `autoApprovers.services` entry approving `tag:dev-service-host` to advertise it. No new tags or auth keys are needed per app.
- Never commit the real tailnet name; docs use `<tailnet>`.

*(Retired 2026-12-21: the HomeBase `config/homebase.json` registry and in-process adapter model.)*

## 5. VaultView-specific architecture

### 5.1 Data source

VaultView reads and writes the AgentVault Obsidian vault (`C:\Drive\AgentVault` on the host; mounted as a workspace volume in Docker, analogous to DevPlanner's `DEVPLANNER_WORKSPACE`). The vault is itself a git repository — VaultView's git integration operates directly on it.

### 5.2 Shared service layer

REST routes and MCP tools **must** call the same underlying service functions — no logic duplicated between the two transports. Suggested layout:

```
/src/services/vault-file.service.ts   read/list/create/replace files; enforces metadata rules
/src/services/vault-git.service.ts    status/diff + single-file stage/unstage/discard/commit via async spawn('git', ...)
/src/routes/vault-files.ts            REST wrapper over vault-file.service
/src/routes/vault-git.ts              REST wrapper over vault-git.service
/src/mcp/tools.ts                     MCP tool definitions, same services, Zod schemas
/src/services/usage.service.ts        search-palette usage (bun:sqlite in DATA_DIR); UI-only, no MCP tool
/src/routes/usage.ts                  REST wrapper over usage.service (/api/usage)
```

### 5.2a Local state: the usage store

The one thing VaultView stores itself: how often Matt opens and edits each file, to rank the search palette (`SPECIFICATION.md` §4.5). It is `bun:sqlite` (built into Bun, no dependency) in WAL mode at `<DATA_DIR>/usage.sqlite`. Rules:
- **Never in the vault.** `ConfigService` refuses a `DATA_DIR` inside `VAULT_ROOT`.
- **Human use only.** Events come from the browser UI; agent writes through REST or MCP never count. Recently modified files get a separate boost from the tree's mtime instead.
- **Loaded lazily.** `bun:sqlite` is imported on first use, so the app still loads under Node (vitest), where the usage routes answer 503. Types come from a small `src/types/bun-sqlite.d.ts`, not a Bun types package.
- **Self-limiting.** Scores decay (half-life 14 days), so the per-file table needs no trimming; the event log (sparkline, 30-day count) is pruned after 90 days.

### 5.3 Metadata enforcement

`vault-file.service.ts` is responsible for implementing AgentVault's existing OKF-based metadata standard (defined in `C:\Drive\AgentVault\20-Knowledge\workflows\2026-04-12_artifact-lifecycle-and-templates.md` — do not redefine this in VaultView's own docs, reference it). On create, it should:
- Accept structured inputs (`type`, `title`, `description`, `tags`, `body`, optional explicit path override) rather than requiring the caller to hand-write YAML frontmatter.
- Derive `created`/`updated`, generate a timestamp-first filename, and choose a target folder from the vault's routing rules unless overridden.
- Validate `tags` against the controlled vocabulary and `status` against the OKF lifecycle values.
- Refuse to silently overwrite reserved files (`index.md`, `log.md`).

On replace, it accepts full file content (per the full-replace-only decision) and re-validates frontmatter before writing.

### 5.4 Git integration

`vault-git.service.ts` shells to the local `git` CLI via async `child_process.spawn` (never a synchronous call, which blocks the event loop; a test scans `/src` for one), following DevPlanner's proven pattern (`git status --porcelain=v1 -z --untracked-files=all` for status; `git diff` for the compare view; `git add`/`restore`/`commit --only` for single-file writes, serialized per vault). Implemented fresh for this project, not copied from DevPlanner's source. Contracts and state model: `SPECIFICATION.md` §4.1–§4.3.

- **Status** needs no credentials. Overlapping whole-vault status calls share one git process (no cache: the next call runs git again).
- **Status in Docker on Windows.** A Windows-written index stores inode/uid/dev as 0, so inside the container every tracked file looked stat-dirty and was re-read on each read-only status (2.7 s for 468 files). The entrypoint sets `core.checkStat=minimal` and `core.trustctime=false` (container-only global config), which brings it to ~1.5 s; the rest is `lstat` over the bind mount (~2.3 ms per file). `preloadIndex`, `untrackedCache` and `feature.manyFiles` don't help here. Measurements: `docs/features/2026-12-22-fast-tree-and-hidden-entries.md`.
- **Diff/compare against a remote ref, fetch, or pull** needs git credentials. In Docker, mount the host's SSH agent socket and/or `~/.ssh` read-only, and run `git config --global --add safe.directory <mounted-repo-path>` in the container entrypoint before any git command executes (bind-mounted repos owned by a different UID than the container user otherwise fail git's ownership check).

### 5.5 API surface (finalize in `SPECIFICATION.md`)

REST endpoints, mirrored 1:1 by MCP tools:
- `GET /api/vault/tree` — folder/file listing
- `GET /api/vault/file` — read a file's content + parsed frontmatter
- `POST /api/vault/file` — create a new file (metadata-enforced, per §5.3)
- `PUT /api/vault/file` — replace an existing file's full content
- `GET /api/vault/git/status` — per-file or whole-vault git status
- `GET /api/vault/git/diff` — compare/diff view

### 5.6 Testing

Integration tests (Vitest API, run by `bun test`) run against a small scratch vault fixture under `/test/fixtures/`, never against the real AgentVault — mirrors DevPlanner's and HomeBase's existing test patterns.

## 6. Deferred (not MVP)

- WebSocket-based live updates (file tree changes, git status) — poll or reload for MVP; revisit once the core flow is proven.
- Diff/patch-based (as opposed to full-replace) editing.
- LMApi-driven (Ollama gateway) automatic tagging/categorization of new documents.
