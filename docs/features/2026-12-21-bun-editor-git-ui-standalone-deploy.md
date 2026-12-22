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
| Tailnet exposure | Standalone container with a Tailscale sidecar advertising **`svc:vaultview`**, using tags | It runs independently of other apps. Matt will supply the tailnet policy file to update with `tagOwners`, `autoApprovers.services` and grants. |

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
- A `tailscale/tailscale` sidecar with a tagged auth key, `TS_SERVE_CONFIG` and `svc:vaultview`.
  The app port is not LAN-exposed.
- Return an updated tailnet policy file to Matt, who applies it himself.

### D — Follow-ups
- Point DevPlanner's `ARTIFACT_BASE_URL` and the Scribe/agent links at
  `vaultview.<tailnet>.ts.net`.
- Re-verify `skills/vaultview-writer/SKILL.md`.

## Verification
- `bun run test` passes after 0b, before any new feature work, and again after A.
- `bun run mcp:smoke` passes, which shows the strict agent path is unchanged.
- Manual run against a scratch vault: browse, edit, save (a non-compliant file saves with a
  warning), status dot, diff, stage, commit, then `git log` to confirm.
- Docker: reach `https://vaultview.<tailnet>.ts.net/view?path=…` from another tailnet device and
  commit from inside the container.

## Results

_Record the Node vs Bun RSS measurements and the per-phase outcomes here._
