# VaultView

A small web app + REST API + MCP server for browsing, viewing, creating, and editing markdown documents in the **AgentVault** Obsidian vault — with git status and diff/compare built in.

Despite the name, VaultView is meant to be a **viewer and editor**. It replaces two earlier attempts: **VaultPad**, a Bun + Preact prototype whose snapshot lives in the DevPlanner repo under `docs/prototypes/VaultPad/`, and **DevPlanner's Doc Manager**, which ported VaultPad into the Kanban app. VaultView separates that feature set from DevPlanner so it can stand on its own.

VaultView exists so that both humans and LLM agents can create and update vault documents in the correct location with correct metadata, without needing to know AgentVault's folder conventions or hand-write YAML frontmatter.

## What it does (MVP)

- Browse the AgentVault folder tree and preview any markdown file (rendered), with per-file git status (clean/modified/staged/staged-new/modified-staged/untracked) and a compare/diff view (HEAD or a chosen ref → working tree, or HEAD → staged).
- Create a new markdown file, or fully replace an existing one, via REST API — the server enforces AgentVault's existing frontmatter/metadata standard.
- Do the same operations via an **MCP server**, so agents can act on the vault as native tool calls instead of raw HTTP.
- Edit files in the browser, using raw markdown with a live preview. Saves are lenient: they warn about non-compliant frontmatter instead of blocking. You can also stage, unstage, discard, and commit from the UI. *(The backend is done: `PUT /api/vault/file/raw` and `POST /api/vault/git/{stage,unstage,discard,commit}`, Phase 3c. The UI is Phase 3d.)*
- Run as a standalone Docker container, reachable over Tailscale as the Tailscale Service `vault` (`vault.<tailnet>.ts.net`). See "Deploying" below. The earlier HomeBase-adapter approach is retired.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the technical design and [docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md](docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md) for the full project background and decisions.

## Status

Done:
- Phases 0–3: scaffolding, the integrated browser/viewer/git-status/diff feature, the metadata-enforced create/replace REST API, and the MCP server.
- 3b: the Bun runtime.
- 3c: the editor and git write backend. Git calls are non-blocking. Single-file stage/unstage/discard/commit is serialized per vault. There is a staged diff, and a lenient raw save with mtime conflict detection.
- 4: Docker.
- 5: the standalone Tailscale Service.

Next is Phase 3d, the editor and git UI ported from DevPlanner's Doc Manager, per [docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md](docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md). See [docs/TASKS.md](docs/TASKS.md) for current progress and [docs/SPECIFICATION.md](docs/SPECIFICATION.md) for the REST/MCP API contracts.

## Tech stack

- Bun runtime and package manager (Bun ≥ 1.5). The code stays Node-compatible. TypeScript (strict), Express 5 backend, React 19 + Vite frontend
- Zod for schema validation (REST and MCP)
- Tests written against the Vitest API; run by `bun test` by default, and by Vitest on Node as a portability check
- Tailwind CSS v4

## Project layout

```
/src            Express backend: routes, services, mcp/, config, contracts
/frontend       Vite + React frontend (separate package.json)
/docs           SPECIFICATION.md, ARCHITECTURE.md, DESIGN.md, TASKS.md, plans/, features/, fixes/
/scripts        Dev/build/install helper scripts
/test           Integration tests (Vitest API) + fixtures
```

## Development

Local (non-Docker) dev loop today. Requires Bun ≥ 1.5:

```bash
bun install
(cd frontend && bun install)
cp .env.example .env   # set VAULT_ROOT to a real vault path (defaults to test/fixtures/vault)
bun run dev             # backend (bun --watch) + frontend (Vite) concurrently
bun run test            # bun test, against test/fixtures/vault-template — never the real vault
bun run test:node       # the same suites under Vitest on Node (portability check)
bun run mcp:smoke       # exercises all 6 MCP tools against a scratch fixture vault
bun run build && bun run start   # production build of the backend, served on Bun
```

A Docker-based dev loop (bind-mounted source, hot reload via `bun --watch` + Vite, SSH-mounted git credentials) is planned for Phase 4 — see `docs/ARCHITECTURE.md` §3.

## Deploying (Docker + Tailscale Service)

Production runs as one container. Its port is published on loopback only, and the host's Tailscale exposes it as `svc:vault` → `https://vault.<tailnet>.ts.net` (see `docs/ARCHITECTURE.md` §4).

```bash
# .env (git-ignored): VAULT_HOST_PATH=<path to the vault checkout>, VAULTVIEW_HOST_PORT=17108
docker compose up -d --build        # build + (re)start; also how you deploy an update
docker compose ps                   # should say (healthy)
curl http://127.0.0.1:17108/api/health
```

**Commit author.** The container has no git identity. Commits made through VaultView use `VAULT_GIT_AUTHOR_NAME` / `VAULT_GIT_AUTHOR_EMAIL` from `.env` if set. Otherwise they use the vault's own git config, and failing that `VaultView <vaultview@localhost>`. See `docs/SPECIFICATION.md` §4.3.

One-time host setup, on a machine tagged `tag:dev-service-host`:

```bash
tailscale serve --service=svc:vault --https=443 http://127.0.0.1:17108
```

**Surviving reboots.** Nothing needs a scheduled task:
- Tailscale runs as a Windows service, and the `serve` config is stored in Tailscale's own state.
- The container uses `restart: unless-stopped`, so it comes back whenever Docker comes back.
- Docker Desktop: **Settings → General → "Start Docker Desktop when you sign in to your computer"** must be on. Docker Desktop only starts after a user signs in, so after an unattended Windows Update reboot VaultView stays down until someone signs in.
- Tailscale (Windows): tray icon → **Preferences → "Run unattended"** keeps the tailnet connection up when no one is signed in.

## Data source

VaultView reads and writes the AgentVault vault (a git repository) directly — mounted as a workspace volume in Docker, or pointed at the local path in dev. It does not duplicate AgentVault's metadata/lifecycle standard; it enforces the one already documented in the vault itself.
