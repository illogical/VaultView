# VaultView

A small web app + REST API + MCP server for browsing, viewing, creating, and editing markdown documents in the **AgentVault** Obsidian vault — with git status and diff/compare built in.

VaultView exists so that both humans and LLM agents can create and update vault documents in the correct location with correct metadata, without needing to know AgentVault's folder conventions or hand-write YAML frontmatter.

## What it does (MVP)

- Browse the AgentVault folder tree and preview any markdown file (rendered), with per-file git status (clean/modified/staged/untracked) and a compare/diff view against HEAD or a chosen ref.
- Create a new markdown file, or fully replace an existing one, via REST API — the server enforces AgentVault's existing frontmatter/metadata standard.
- Do the same operations via an **MCP server**, so agents can act on the vault as native tool calls instead of raw HTTP.
- Run as a hosted sibling app under **HomeBase**, reachable over Tailnet, via a HomeBase adapter module (no standalone Tailscale config).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the technical design and [docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md](docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md) for the full project background and decisions.

## Status

Early scaffolding. See [docs/TASKS.md](docs/TASKS.md) for current progress once created, and [docs/SPECIFICATION.md](docs/SPECIFICATION.md) for the REST/MCP API contracts.

## Tech stack

- Node.js ≥24, TypeScript (strict), Express 5 backend, React 19 + Vite frontend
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

Docker-based dev loop, following HomeBase's pattern (bind-mounted source, hot reload via nodemon + Vite). See `docs/ARCHITECTURE.md` §3 for details once the Dockerfile and compose files exist.

## Data source

VaultView reads and writes the AgentVault vault (a git repository) directly — mounted as a workspace volume in Docker, or pointed at the local path in dev. It does not duplicate AgentVault's metadata/lifecycle standard; it enforces the one already documented in the vault itself.
