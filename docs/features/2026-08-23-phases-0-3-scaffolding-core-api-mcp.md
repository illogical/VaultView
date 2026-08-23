---
type: implementation-plan
title: "VaultView Phases 0–3: scaffolding, browser/git core, create/replace API, MCP server"
description: "Implementation plan for scaffolding VaultView and building the file browser/git core, metadata-enforced create/replace API, and MCP server."
tags: [Plan, Software, API]
status: draft
owner: "Matt / Agent"
created: 2026-08-23
updated: 2026-08-23
---

# VaultView Phases 0–3 implementation plan

## Objective

Stand up VaultView's backend + frontend scaffolding and implement `TASKS.md` Phases 0–3: project
scaffolding, the integrated file-browser/viewer/git-status/diff feature, the metadata-enforced
create/replace REST API, and the MCP server that mirrors it — all per `docs/SPECIFICATION.md` and
`docs/ARCHITECTURE.md`. Phases 4–6 (Docker, HomeBase adapter, skill finalization) are out of scope
for this plan.

## Scope

In scope (this plan):
- Phase 0: backend/frontend package.json, TS configs, dev orchestration, Vitest config, test
  fixture vault, `.env.example`, repo layout, `ConfigService`.
- Phase 1: `vault-git.service.ts`, `vault-file.service.ts` (read/list), REST read routes, frontend
  3-column browser + markdown preview + git status dot + diff view.
- Phase 2: shared Zod schemas, create/replace algorithm in `vault-file.service.ts`, REST write
  routes, tests.
- Phase 3: MCP server (`src/mcp/tools.ts` + `src/mcp/server.ts`) mirroring the REST routes via the
  same service functions.

Out of scope: Docker (Phase 4), HomeBase adapter (Phase 5), skill re-verification (Phase 6),
WebSockets, diff/patch editing, LMApi auto-tagging — all per `ARCHITECTURE.md` §6 and
`SPECIFICATION.md` §9.

## Assumptions / Context

- AgentVault's base path must be configurable (not hardcoded to `C:\Drive\AgentVault`), since dev
  happens on this machine, not the Windows host referenced in the handoff. A `ConfigService`
  centralizes this and all other env-derived settings.
- `ConfigService` pattern: a class with one property per config key, each given a sane default
  value at declaration time; a `load()` method reads `.env` (via `dotenv`) and overrides only the
  keys actually present. Consumers import a singleton instance, never call `process.env` directly.
- Frontmatter parsing/serialization uses `gray-matter` (small, well-known, keeps YAML edge cases
  out of hand-rolled code).
- MCP server uses `@modelcontextprotocol/sdk`.
- Test fixture vault lives at `test/fixtures/vault/`, is its own local git repo (initialized by a
  setup step, not committed as a `.git` dir), and is never the real AgentVault.
- Frontend scope for this plan is functional, not pixel-polished — DESIGN.md tokens applied via
  Tailwind config, but visual refinement can iterate later.

## Affected files / systems

```
/src
  /config/config.service.ts
  /schemas/vault.schemas.ts
  /services/vault-file.service.ts
  /services/vault-git.service.ts
  /routes/vault-files.ts
  /routes/vault-git.ts
  /mcp/tools.ts
  /mcp/server.ts
  app.ts
  dev.ts
/frontend
  package.json, vite.config.ts, tsconfig.client.json, tailwind config, index.html
  src/main.tsx, App.tsx, components/*, lib/api.ts, index.css
/test
  fixtures/vault/** (+ setup script to git-init it)
  *.test.ts
/scripts
  dev orchestration
package.json, tsconfig.json, vitest.config.ts, .env.example
```

## High-level tasks

1. **Phase 0** — scaffold backend/frontend packages, TS configs, `ConfigService`, Vitest config,
   fixture vault, dev orchestration script, `.env.example`.
2. **Phase 1** — git service (status/diff via `spawnSync`), file service (read/list/frontmatter
   parse), REST read routes, frontend browser/viewer/diff UI, integration tests.
3. **Phase 2** — shared Zod schemas (`src/schemas/vault.schemas.ts`), create/replace algorithm
   (filename/folder derivation, tag/status validation, reserved-file + path-traversal guards),
   REST write routes, tests covering the failure matrix from `TASKS.md`.
4. **Phase 3** — MCP tools mirroring the REST routes 1:1 via the same service calls, tool
   descriptions stating enforcement behavior, a smoke-test script exercising each tool against the
   fixture vault.

## Verification

- `npm run typecheck` (backend + frontend) passes under strict TS settings.
- `npm test` (Vitest) passes: tree listing, file read, git status, git diff, create (valid +
  invalid tag/status/reserved-file/path-traversal), replace (404, `created` preserved, `updated`
  bumped).
- Manual: `npm run dev` boots backend + frontend concurrently; browsing the fixture vault in the
  browser renders the tree, a markdown file, its git status dot, and a diff.
- MCP smoke-test script runs each of the 6 tools once against the fixture vault and prints
  results.

## Risks / follow-ups

- `gray-matter` and `@modelcontextprotocol/sdk` are new dependencies not named in
  `ARCHITECTURE.md` §1 — acceptable since they don't duplicate an already-standardized concern
  (frontmatter parsing, MCP transport) the way a second validation/CSS/test library would.
- Frontend visual fidelity to DESIGN.md is best-effort in this pass; a follow-up pass can tighten
  spacing/typography once the core flow is proven.
- Phase 4–6 items (Docker, HomeBase adapter, skill sync) are deliberately deferred to a later plan.
