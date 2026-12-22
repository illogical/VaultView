---
type: implementation-plan
title: "VaultView: fast file browser in Docker, hidden entries skipped"
description: "Stop the bottom file browser looking empty while it loads: a loading state, a tree that no longer waits on git status, faster git status inside the container, and dot-entries hidden."
tags: [Plan, Software, Docker, Git]
status: done
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView: fast file browser in Docker, hidden entries skipped

## Objective

In the Docker instance, the bottom file browser showed "AgentVault / No subfolders / No files" for about 3 s after opening. That is not an access problem. It has two causes:

1. **UI.** `FileBrowserColumns` renders `tree ?? []` while the tree is still `null`, so "loading" looks like "empty".
2. **Slow endpoint.** `GET /api/vault/tree` took about 3.1 s, because it waits on a full `git status --porcelain=v1 -z --untracked-files=all`. That takes about 2.7 s in the container and 0.13 s on the host, for the same 657 paths.

## Decisions (Matt, 2026-12-22)

- Hide **all** hidden (dot) files and folders in the browser for now: `.agents`, `.claude`, `.obsidian`, `.gitignore`. A settings toggle is a possible later feature.
- Align the local `.env` `VAULT_ROOT` (used only outside Docker) with the LocalDev vault.
- Code-file viewing is its own follow-on plan: `docs/features/2026-12-22-code-file-viewing.md`.

## Research: why git status is slow in the container

Measured inside the container. All runs are read-only (`GIT_OPTIONAL_LOCKS=0`, as the server runs them), with trace2 on.

| run | `-uall` | `-uno` |
|---|---|---|
| container config at the time | 2690 ms | 2391 ms |
| `-c core.checkStat=minimal -c core.trustctime=false` | 1508 ms | 1184 ms |

- **Most of the cost is tracked files, not the untracked search.**
  - The vault's index was written by Windows git, which stores inode, uid and dev as 0. Inside the container `lstat` reports real values, so every tracked file looks stat-dirty, and git re-reads its contents to compare.
  - The server's status is read-only, so git never writes the refreshed index back. The cost repeats on every call.
  - With `checkStat=minimal` (whole-second mtime and size only) and `trustctime=false`, trace2 shows `refresh/sum_scan:0`: nothing is re-read.
- **What remains is the bind mount itself.**
  - 468 `lstat` calls take about 1.1 s, about 2.3 ms each.
  - The untracked-file walk takes about 0.32 s (189 directories, 657 paths).
- **Ruled out:**
  - `core.preloadIndex` (on by default): its threads start only at about 500 index entries, and the vault has 468.
  - `core.untrackedCache` and `feature.manyFiles`: their caches persist only when git writes the index, which a read-only status never does.
  - fsmonitor: there is no built-in daemon on Linux, and inotify doesn't see Windows bind-mount changes anyway.
- **Trade-off of `checkStat=minimal`:**
  - An edit within the same second that keeps the file size identical is missed until the file changes again.
  - Windows git stores no inode or uid either, so its checks are already close to this.
  - The settings are container-only (global gitconfig in the entrypoint). The vault's `.git/config` sets neither key, so the global value applies.

Other timings: the tree walk alone takes about 0.45 s; opening one file takes about 0.08 s, because its status is scoped to that file.

## Design

1. **Container git settings.** `docker/entrypoint.sh` adds `git config --global core.checkStat minimal` and `core.trustctime false`.
2. **Tree first, status after.**
   - `GET /api/vault/tree` takes an optional `gitStatus=true|false` query. The default stays `true`, so existing callers are unchanged.
   - The REST-only schema `ListTreeQuery` extends `ListTreeInput`. The MCP `vault_list_tree` schema is unchanged.
   - The browser asks for `gitStatus=false`, renders at once, then calls `GET /api/vault/git/status` (whole vault) and adds the dots.
3. **Shared in-flight status.** Concurrent unscoped `getGitStatus` calls for the same vault share one git process. The promise is dropped when it settles, so there is no TTL and results are never stale.
4. **Hidden entries.**
   - `listTree(vaultRoot, subPath, { includeHidden })` skips names starting with "." when `includeHidden` is false.
   - The REST route passes false. MCP keeps its current output, so agents still see `.agents/skills`.
   - A hidden file still opens by direct path.
5. **UI states.**
   - While the tree loads, the browser shows "Loading…".
   - If the tree fails, it shows only the error, not "No files".
   - Dots: a store entry wins, then the scan result, then "clean" once the scan has loaded. While the scan is pending, no dot is shown.
   - If the status scan fails, a muted "Git status unavailable" line shows, and the tree stays usable.

## Steps

- [x] Entrypoint git settings, rebuild, re-measure
- [x] Backend: `ListTreeQuery`, `gitStatus=false`, `includeHidden`, shared in-flight status
- [x] Frontend: `api.getTree({ gitStatus })`, `api.getAllStatuses()`, loading/error/pending states
- [x] Tests, backend and frontend
- [x] SPECIFICATION.md, ARCHITECTURE.md, README.md, TASKS.md

## Verification

- `bun run test` and `bun run typecheck` pass.
- `/api/vault/tree?gitStatus=false` responds in about 0.4 s, and `/api/vault/git/status` in about 1.5 s.
- Container `git status` still matches the host, with no false "modified" entries.
- In the browser: "Loading…", then folders without dot-entries, then the dots.

## Results

Done 2026-12-22.

| measurement (live container) | before | after |
|---|---|---|
| `GET /api/vault/git/status` (whole vault) | 2.69 s | 1.53 s |
| `GET /api/vault/tree` (annotated, default) | 3.14 s | 1.87 s |
| `GET /api/vault/tree?gitStatus=false` | n/a | 0.37 s |
| Browser: tree visible after opening the panel | ~3.1 s, showing "No files" until then | ~0.95 s, showing "Loading…" until then |
| Browser: dots visible | with the tree | 1.8 s |

- Container and host `git status` both report the vault clean after the change: no false "modified" entries.
- **Found while verifying.** The browser first showed dots at 3.3 s. React StrictMode (always on in this dev-mode instance) mounts effects twice, and Chrome queues an identical GET behind the one still in flight, so the discarded request held up the real one for a whole scan. The effect now aborts its requests on cleanup (`AbortController`), which brought the dots to 1.8 s.
- In the browser the tree takes ~0.7 s rather than 0.37 s, because it shares the bind mount with the status scan running at the same time.
- Hidden entries: the REST tree has no `.agents`, `.claude`, `.obsidian` or `.gitignore`; MCP `vault_tree` still lists them.
- Tests: 308 pass (12 new). `bun run typecheck` is clean.
- `.env` `VAULT_ROOT` (host runs only) now points to the LocalDev AgentVault checkout, the same vault Docker mounts.
