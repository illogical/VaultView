---
type: implementation-plan
title: "VaultView: Bun runtime, editor + git UI, standalone Tailscale deploy"
description: "Plan to move VaultView to Bun, port DevPlanner's Doc Manager editor and git UI, and deploy as a standalone Tailscale Service."
tags: [Plan, Software, API]
status: draft
owner: "Matt / Agent"
created: 2026-12-21
updated: 2026-12-21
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

### B — Frontend (port DevPlanner Doc Manager in pattern)
- Routes `/view`, `/editor`, `/diff?path=…` (the same URL shape as VaultPad) and a top nav.
- A Zustand store (file, git and UI slices).
- Editor: raw text plus live preview, an unsaved-changes guard, Ctrl+S, and a frontmatter-warning
  banner.
- Git panel (stage, unstage, discard, commit), a diff mode switcher, and a recent-files sidebar.
- Reference: DevPlanner `frontend/src/pages/{Viewer,Editor,DiffViewer}Page.tsx`,
  `components/doc/*`, `store/slices/gitSlice.ts`.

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
