# Architecture

This document has two audiences: it defines **VaultView's** architecture concretely, and it doubles as a **standard for future HomeBase-family sibling projects** — copy and adapt it rather than starting from a blank page. Sections marked *(standard)* apply to any new sibling project; sections marked *(VaultView-specific)* apply to this project only.

## 1. Tech baseline *(standard)*

Match HomeBase's current versions unless there's a specific reason to diverge:

| Concern | Choice |
|---|---|
| Runtime | Node.js ≥24 |
| Package manager | npm (with committed `package-lock.json`) |
| Language | TypeScript ^7.0.2, strict mode (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`) |
| Backend framework | Express ^5.2.1 |
| Frontend framework | React ^19.2.8 + Vite ^8.2.1 |
| Schema/validation | Zod (latest 4.x) — used for both REST request/response shapes and MCP tool schemas |
| Testing | Vitest ^4.1.10 + @testing-library/{react,dom} |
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
- **`build`**: `npm ci`, compile backend (`tsc`) and frontend (`vite build`) into `dist/`.
- **`dev`**: `npm ci` only, no bundling — source is bind-mounted at runtime, watchers do the compiling.
- **`runtime`**: `npm ci --omit=dev`, copies the `build` stage's `dist/`, no dev tooling.

`docker-compose.dev.yml`:
- Bind-mounts the full repo (`.:/app`); a **named volume** for `node_modules` so the bind mount doesn't shadow container-installed deps.
- Backend hot reload: `nodemon --legacy-watch --watch src --ext ts,json --exec 'node --import tsx src/dev.ts'`.
- Frontend hot reload: Vite dev server with `CHOKIDAR_USEPOLLING=true`.
- Both use polling because native filesystem-event watching is unreliable through Windows Docker Desktop's bind-mount layer.

`docker-compose.yml` (production): rebuild-to-deploy, no bind mounts, `runtime` stage image.

## 4. Sibling-app integration with HomeBase *(standard)*

- Register in HomeBase's `config/homebase.json` (`id`, `repoPath` relative to the workspace root, `adapterPath`, `enabled`, optional `adapterConfig`) — this is a manual step on the HomeBase side after the new project exists and runs (see the handoff's §8 follow-ups for VaultView specifically).
- HomeBase's `scripts/installSiblingDeps.mjs` runs `npm install --no-package-lock` in each enabled sibling's `repoPath` — no extra work required in the sibling repo itself beyond having a normal `package.json`.
- A named `<project>-node-modules` volume is mounted at `/workspace/<AppName>/node_modules` in HomeBase's compose files to prevent the bind mount from polluting the container's installed deps.
- **Tailnet exposure**: HomeBase publishes the container port to `127.0.0.1` only (never LAN-exposed); a host-level Tailscale Serve process proxies `https://home.<tailnet>.ts.net` (or a sub-path/sub-host) to that loopback port. Tailscale itself runs on the host, not inside any container.

## 5. VaultView-specific architecture

### 5.1 Data source

VaultView reads and writes the AgentVault Obsidian vault (`C:\Drive\AgentVault` on the host; mounted as a workspace volume in Docker, analogous to DevPlanner's `DEVPLANNER_WORKSPACE`). The vault is itself a git repository — VaultView's git integration operates directly on it.

### 5.2 Shared service layer

REST routes and MCP tools **must** call the same underlying service functions — no logic duplicated between the two transports. Suggested layout:

```
/src/services/vault-file.service.ts   read/list/create/replace files; enforces metadata rules
/src/services/vault-git.service.ts    status/diff/show via spawnSync('git', ...)
/src/routes/vault-files.ts            REST wrapper over vault-file.service
/src/routes/vault-git.ts              REST wrapper over vault-git.service
/src/mcp/tools.ts                     MCP tool definitions, same services, Zod schemas
```

### 5.3 Metadata enforcement

`vault-file.service.ts` is responsible for implementing AgentVault's existing OKF-based metadata standard (defined in `C:\Drive\AgentVault\20-Knowledge\workflows\2026-04-12_artifact-lifecycle-and-templates.md` — do not redefine this in VaultView's own docs, reference it). On create, it should:
- Accept structured inputs (`type`, `title`, `description`, `tags`, `body`, optional explicit path override) rather than requiring the caller to hand-write YAML frontmatter.
- Derive `created`/`updated`, generate a timestamp-first filename, and choose a target folder from the vault's routing rules unless overridden.
- Validate `tags` against the controlled vocabulary and `status` against the OKF lifecycle values.
- Refuse to silently overwrite reserved files (`index.md`, `log.md`).

On replace, it accepts full file content (per the full-replace-only decision) and re-validates frontmatter before writing.

### 5.4 Git integration

`vault-git.service.ts` shells to the local `git` CLI via `spawnSync`, following DevPlanner's proven pattern (`git status --porcelain=v1` for status; `git diff`/`git show` for the compare view) — implemented fresh for this project, not copied from DevPlanner's source.

- **Status** needs no credentials.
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

Vitest integration tests run against a small scratch vault fixture under `/test/fixtures/`, never against the real AgentVault — mirrors DevPlanner's and HomeBase's existing test patterns.

## 6. Deferred (not MVP)

- WebSocket-based live updates (file tree changes, git status) — poll or reload for MVP; revisit once the core flow is proven.
- Diff/patch-based (as opposed to full-replace) editing.
- LMApi-driven (Ollama gateway) automatic tagging/categorization of new documents.
