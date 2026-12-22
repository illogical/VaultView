# syntax=docker/dockerfile:1
# Three stages per docs/ARCHITECTURE.md §3: build, dev, runtime.

ARG BUN_VERSION=1.5

# ---- build: install everything, compile backend (tsc) + frontend (vite) ----
FROM oven/bun:${BUN_VERSION} AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY frontend/package.json frontend/bun.lock ./frontend/
RUN cd frontend && bun install --frozen-lockfile
COPY . .
RUN bun run build && bun run build:frontend

# ---- dev: deps only; source is bind-mounted, watchers compile ----
# The one VaultView instance (docker-compose.yml): Vite on 17114 (published),
# Express on 4000 behind it, inside the container only.
FROM oven/bun:${BUN_VERSION} AS dev
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY frontend/package.json frontend/bun.lock ./frontend/
RUN cd frontend && bun install --frozen-lockfile
COPY docker/entrypoint.sh /usr/local/bin/vaultview-entrypoint
RUN chmod +x /usr/local/bin/vaultview-entrypoint
EXPOSE 17114
# Through Vite's /api proxy, so it checks both servers.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -fsS http://127.0.0.1:17114/api/health || exit 1
ENTRYPOINT ["/usr/local/bin/vaultview-entrypoint"]
CMD ["bun", "run", "dev:docker"]

# ---- runtime: production deps + built output only ----
FROM oven/bun:${BUN_VERSION} AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    PORT=4000 \
    VAULT_ROOT=/vault \
    FRONTEND_DIST=/app/frontend/dist
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY --from=build /app/dist ./dist
COPY --from=build /app/frontend/dist ./frontend/dist
COPY docker/entrypoint.sh /usr/local/bin/vaultview-entrypoint
RUN chmod +x /usr/local/bin/vaultview-entrypoint
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS http://127.0.0.1:4000/api/health || exit 1
ENTRYPOINT ["/usr/local/bin/vaultview-entrypoint"]
CMD ["bun", "dist/src/index.js"]
