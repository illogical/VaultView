# VaultView

A small web app + REST API + MCP server for browsing, viewing, creating, and editing markdown documents in the **AgentVault** Obsidian vault — with git status and diff/compare built in.

Despite the name, VaultView is meant to be a **viewer and editor**. It replaces two earlier attempts: **VaultPad**, a Bun + Preact prototype whose snapshot lives in the DevPlanner repo under `docs/prototypes/VaultPad/`, and **DevPlanner's Doc Manager**, which ported VaultPad into the Kanban app. VaultView separates that feature set from DevPlanner so it can stand on its own.

VaultView exists so that both humans and LLM agents can create and update vault documents in the correct location with correct metadata, without needing to know AgentVault's folder conventions or hand-write YAML frontmatter.

## What it does (MVP)

- Browse the AgentVault folder tree and preview any markdown file (rendered), with per-file git status (clean/modified/staged/untracked) and a compare/diff view against HEAD or a chosen ref.
- Create a new markdown file, or fully replace an existing one, via REST API — the server enforces AgentVault's existing frontmatter/metadata standard.
- Do the same operations via an **MCP server**, so agents can act on the vault as native tool calls instead of raw HTTP.
- Edit files in the browser, using raw markdown with a live preview. Saves are lenient: they warn about non-compliant frontmatter instead of blocking. You can also stage, unstage, discard, and commit from the UI. *(Planned: TASKS Phase 3c/3d.)*
- Run as a standalone Docker container, reachable over Tailscale as the Tailscale Service `vaultview`. *(Planned: Phases 4–5. The earlier HomeBase-adapter approach is retired.)*

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the technical design and [docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md](docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md) for the full project background and decisions.

## Status

Phases 0–3 of `docs/TASKS.md` are implemented: project scaffolding, the integrated file browser/viewer/git-status/diff feature, the metadata-enforced create/replace REST API, and the MCP server. Next up, per [docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md](docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md): move the runtime to Bun, add the editor and git write UI (ported from DevPlanner's Doc Manager), and package it in Docker as a standalone Tailscale Service. See [docs/TASKS.md](docs/TASKS.md) for current progress and [docs/SPECIFICATION.md](docs/SPECIFICATION.md) for the REST/MCP API contracts.

## Tech stack

- Bun runtime and package manager (migration in progress; today's scripts still use npm/Node). The code stays Node-compatible. TypeScript (strict), Express 5 backend, React 19 + Vite frontend
- Zod for schema validation (REST and MCP)
- Vitest for testing
- Tailwind CSS v4

## Project layout

```
/src            Express backend: routes, services, mcp/, config, contracts
/frontend       Vite + React frontend (separate package.json)
/docs           SPECIFICATION.md, ARCHITECTURE.md, DESIGN.md, TASKS.md, plans/, features/, fixes/
/scripts        Dev/build/install helper scripts
/test           Vitest integration tests + fixtures
```

## Development

Local (non-Docker) dev loop today:

```bash
npm install
(cd frontend && npm install)
cp .env.example .env   # set VAULT_ROOT to a real vault path (defaults to test/fixtures/vault)
npm run dev             # backend (nodemon) + frontend (Vite) concurrently
npm test                # Vitest, against test/fixtures/vault-template — never the real vault
npm run mcp:smoke       # exercises all 6 MCP tools against a scratch fixture vault
```

A Docker-based dev loop (bind-mounted source, hot reload via nodemon + Vite, SSH-mounted git credentials) is planned for Phase 4 — see `docs/ARCHITECTURE.md` §3.

## Data source

VaultView reads and writes the AgentVault vault (a git repository) directly — mounted as a workspace volume in Docker, or pointed at the local path in dev. It does not duplicate AgentVault's metadata/lifecycle standard; it enforces the one already documented in the vault itself.
