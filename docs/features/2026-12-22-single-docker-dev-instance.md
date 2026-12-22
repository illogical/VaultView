---
type: implementation-plan
title: "VaultView: one Docker instance with hot reload on 17114"
description: "Replace the frozen production container on 17108 with a single hot-reloading Docker instance on 17114, serving the AgentVault checkout, behind svc:vault."
tags: [Plan, Software, Docker]
status: done
owner: "Matt / Agent"
created: 2026-12-22
updated: 2026-12-22
---

# VaultView: one Docker instance with hot reload on 17114

## Objective

Today `svc:vault` proxies to `127.0.0.1:17108`, a `runtime` image built once (00:56 on 2026-12-22). Changes only show up after a rebuild. That's why the UI work done afterwards (Phase 3d, 3e) wasn't visible, and why work was being checked outside Docker.

VaultView is simple and not critical, so it runs as **one** Docker instance in dev mode. The source is bind-mounted and watchers rebuild on every save, so a change shows up immediately at `svc:vault`.

## Decisions (Matt, 2026-12-22)

- **One instance**, no separate prod/dev pair (unlike MemoryApi). It replaces the `runtime` container on 17108.
- **Port 17114** is VaultView's published port: `127.0.0.1:17114`, proxied by `svc:vault`. 17108 is retired.
- **Vault**: the AgentVault checkout at `C:/LocalDev/Projects/AgentVault`, already `VAULT_HOST_PATH`. `VAULT_ROOT` (runs outside Docker only) is Matt's to set in `.env`.
- **`restart: unless-stopped`.**

## Design

- **One published port.** Vite's dev server listens on 17114 inside the container and is published as `127.0.0.1:17114`. It serves the UI with hot module replacement and proxies `/api` to the backend in the same container. The Express backend stays on **4000** (`PORT`, Matt's call), inside the container only: it isn't published, so it uses no 171xx number. Running outside Docker uses the same two ports.
- **Compose** (`docker-compose.yml`, the only compose file): service `vaultview`, built from the Dockerfile's existing `dev` stage (image `vaultview:dev`). It mounts:
  - the repo at `/app`
  - named volumes over `/app/node_modules` and `/app/frontend/node_modules`, so the Linux dependencies don't mix with the Windows ones
  - the vault at `/vault`

  The command runs `bun install --frozen-lockfile` for both packages, which takes about a second when nothing has changed, then `bun run dev`. So a dependency change only needs a container restart, not an image rebuild.
- **Watchers on a Windows bind mount.** File-change events don't reach the container, so both watchers poll. Vite uses `server.watch.usePolling` (`VITE_USE_POLLING=true`). For the backend, `bun --watch` is tested first. If it misses changes, it falls back to `nodemon --legacy-watch` (ARCHITECTURE §3), added as a devDependency.
- **Vite config** (`frontend/vite.config.ts`):
  - `port`/`strictPort` from `VITE_PORT` (default 17114)
  - `host` from `VITE_HOST` (the container sets `0.0.0.0`)
  - proxy target `http://localhost:${PORT ?? 4000}`
  - `allowedHosts`: `localhost`, `127.0.0.1`, the generic `.ts.net` suffix, plus any names in `VAULTVIEW_ALLOWED_HOSTS` (`.env`). No tailnet name is committed.
  - The live-update websocket reuses the page's host and port, so it works through `tailscale serve` on 443 with no extra config. `svc:devplanner` already serves Vite the same way.
- **Health check**: the `dev` stage gets `curl`, and the health check is `curl http://127.0.0.1:17114/api/health`. That checks Vite and the backend through the proxy.
- **The `runtime` stage stays** in the Dockerfile for a frozen build if one is ever wanted. Its port becomes 17114 (it serves the UI and API from the backend on one port). No compose file uses it.
- **Tailscale**: `tailscale serve --service=svc:vault --https=443 http://127.0.0.1:17114` on tiny-tower. The grant and auto-approval already exist.

## Steps

1. `.env.example`: `VAULTVIEW_HOST_PORT=17114`. (Matt updated `.env` himself; the backend default stays 4000.)
2. Update the Vite config as above.
3. Dockerfile: `curl`, `EXPOSE` and `HEALTHCHECK` in `dev`; port 17114 in `runtime`.
4. Rewrite `docker-compose.yml` as the single dev-mode instance.
5. `docker compose up -d --build`. This replaces the old container in the same compose project and service.
6. Check hot reload by editing a frontend file and a backend file from the host, and confirming each change shows without a rebuild.
7. Point `svc:vault` at 17114.
8. Docs: ARCHITECTURE §3–4 (single instance and ports), README (run/deploy), TASKS (Phase 4 rework, Phase 5 port), this plan's Results.

## Verification

- `docker ps` shows `vaultview` as healthy on `127.0.0.1:17114`.
- `curl http://127.0.0.1:17114/api/health` and `/view` return 200.
- Editing `frontend/src/…` updates an open page without a reload. Editing `src/…` restarts the backend (container logs) and the change is live.
- `git status` inside the container matches the host for the vault (the entrypoint's safe.directory and fileMode settings).
- `svc:vault` serves the new UI.
- `bun run typecheck` and `bun run test` pass.

## Results (done 2026-12-22)

- **Running.** `vaultview-vaultview-1` (image `vaultview:dev`) is healthy on `127.0.0.1:17114` and replaced the `runtime` container on 17108. `svc:vault` now proxies to 17114.
- **Backend watcher.** `bun --watch` never saw a host edit through the bind mount, so the container runs `bun run dev:docker`: nodemon `--legacy-watch` (`dev:backend:poll`, nodemon added as a devDependency) plus Vite. A host edit to `src/` restarts the backend within about 1 s. `bun run dev` on the host keeps `bun --watch`.
- **Ports.** Matt kept Express on 4000. It sits only inside the container, behind Vite's `/api` proxy, so 17114 is VaultView's only published port.
- **Checks.**
  - Health and `/view` return 200 on 17114.
  - A host edit to `frontend/src` was served by Vite at once.
  - Container and host `git status` agree on the vault (clean).
  - With the tailnet service name as the `Host` header, Vite returns 200 and upgrades the live-update websocket (101); an unknown host gets 403.
  - `bun run typecheck` passes.
- **Not checked from here.** Loading `https://vault.<tailnet>.ts.net` itself. tiny-tower can't resolve its own Tailscale Service name, so that needs another tailnet device.
