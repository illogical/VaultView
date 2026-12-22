# VaultView

A small web app + REST API + MCP server for browsing, viewing, creating, and editing markdown documents in the **AgentVault** Obsidian vault — with git status and diff/compare built in.

Despite the name, VaultView is meant to be a **viewer and editor**. It replaces two earlier attempts: **VaultPad**, a Bun + Preact prototype whose snapshot lives in the DevPlanner repo under `docs/prototypes/VaultPad/`, and **DevPlanner's Doc Manager**, which ported VaultPad into the Kanban app. VaultView separates that feature set from DevPlanner so it can stand on its own.

VaultView exists so that both humans and LLM agents can create and update vault documents in the correct location with correct metadata, without needing to know AgentVault's folder conventions or hand-write YAML frontmatter.

## What it does (MVP)

- Browse the AgentVault folder tree in a resizable bottom panel that spans the full window width, and preview any markdown file. The browser shows the folder path as a chain of columns: the vault root is always open, each level of the open folder gets its own column, and on a narrow window the middle levels fold into slim rails. Hidden (dot) files and folders are left out. The tree is cached, so the panel opens at once and refreshes in the background, and git status dots fill in just after it. The preview has a VS Code–style heading scale and code blocks highlighted by Shiki in VS Code's Dark+ theme (C#, TypeScript/TSX, JavaScript/JSX, Bash, PowerShell, Python, HTML, CSS and more). Each file shows its git status (clean/modified/staged/staged-new/modified-staged/untracked), and a JetBrains-style diff view, side by side or unified, compares HEAD with the working tree or with the staged version. The UI uses a navy-and-yellow palette taken from VS Code's Cobalt2 theme.
- Create a new markdown file, or fully replace an existing one, via REST API — the server enforces AgentVault's existing frontmatter/metadata standard.
- Do the same operations via an **MCP server**, so agents can act on the vault as native tool calls instead of raw HTTP.
- Edit files in the browser, using raw markdown with a live preview (`/editor`). Ctrl+S saves, and leaving with unsaved edits asks first. Saves are lenient: they warn about non-compliant frontmatter instead of blocking. If the file changed on disk since you opened it (for example in Obsidian), you can reload it or overwrite it.
- Find any file fast with a Raycast / VS Code–style **search palette** (Ctrl/⌘+K; Ctrl/⌘+P for files only; `>` for commands). Fuzzy matching, results grouped by vault folder, a preview pane, and ranking by what you actually open and edit (fading over a couple of weeks), with a boost for files agents just wrote.
- Stage, unstage, discard, and commit a file from the git panel on every page, with a diff view (`/diff`) that switches between the working tree and the index.
- Run as a standalone Docker container, reachable over Tailscale as the Tailscale Service `vault` (`vault.<tailnet>.ts.net`). See "Deploying" below. The earlier HomeBase-adapter approach is retired.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the technical design and [docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md](docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md) for the full project background and decisions.

## Status

Done:
- Phases 0–3: scaffolding, the integrated browser/viewer/git-status/diff feature, the metadata-enforced create/replace REST API, and the MCP server.
- 3b: the Bun runtime.
- 3c: the editor and git write backend. Git calls are non-blocking. Single-file stage/unstage/discard/commit is serialized per vault. There is a staged diff, and a lenient raw save with mtime conflict detection.
- 3d: the viewer, editor, and diff UI, ported in pattern from DevPlanner's Doc Manager. Routes `/view`, `/editor`, and `/diff`, a Zustand store, the git panel, the diff mode switcher, and recent files. Plan and design: [docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md](docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md) §B.
- 3e: UI polish. The file browser moved to a bottom panel, the diff became a side-by-side viewer in JetBrains style, the markdown preview got real typography, and code blocks are highlighted by Shiki. Plan: [docs/features/2026-12-22-bottom-browser-diff-markdown-ui.md](docs/features/2026-12-22-bottom-browser-diff-markdown-ui.md).
- 3k: keyboard shortcuts. The file browser works from the keyboard, with a focus ring, and a few app-wide keys switch views and toggle the browser. Press `?` for the list (see [Keyboard shortcuts](#keyboard-shortcuts)). Plan: [docs/features/2026-12-22-keyboard-shortcuts.md](docs/features/2026-12-22-keyboard-shortcuts.md).
- 3l: the search palette and usage ranking. Usage is kept in `bun:sqlite` in VaultView's own data folder (`DATA_DIR`), never in the vault. Plan: [docs/features/2026-12-22-search-palette-and-usage-ranking.md](docs/features/2026-12-22-search-palette-and-usage-ranking.md).
- 4: Docker.
- 5: the standalone Tailscale Service. The production container is up; the remaining manual checks (reaching it from another device, reboot survival) are listed under Phase 5 in [docs/TASKS.md](docs/TASKS.md).

See [docs/TASKS.md](docs/TASKS.md) for current progress and [docs/SPECIFICATION.md](docs/SPECIFICATION.md) (including §4.4, the browser routes) for the REST/MCP API contracts.

## Keyboard shortcuts

Press `?` anywhere outside a text field, or click the ? in the bottom bar, for the full list. On a Mac, ⌘ replaces Ctrl and ⌥ replaces Alt.

| Keys | Action |
|---|---|
| Ctrl+K | Search palette: files and commands (`>` lists only commands) |
| Ctrl+P | Search palette, files only |
| Ctrl+B | Open the file browser and focus it; press again to close it |
| Alt+1 / Alt+2 / Alt+3 | View / Editor / Diff for the open file |
| ? | Shortcuts overlay |
| Esc | Close the overlay, a menu, or the file browser |
| Ctrl+S | Save (Editor) |
| F7 / Shift+F7 | Next / previous difference (Diff) |

**In the search palette:** ↑ / ↓ move, Enter opens in the current page type, Ctrl+Enter opens in the Editor, Shift+Enter reveals the file in the browser, Ctrl+K shows actions for the selected file (including "Reset ranking"), Esc closes. An open from the palette or the Recent list counts toward ranking right away; any other open counts after 10 s, and a save counts as an edit (worth three views).

**In the file browser:**
- ↑ / ↓ move through a column. In a folder column, they open each folder as you go, as in Finder.
- ← / → move between columns without changing what's open.
- Home / End jump to the first or last item.
- Enter opens a folder or file. The page type stays the same, and the browser stays open.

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
bun run test            # bun test: backend suites against test/fixtures/vault-template, plus frontend tests (frontend/src/__tests__) — never the real vault
bun run test:node       # the same suites under Vitest on Node (portability check)
bun run test:e2e        # Playwright: the diff viewer and keyboard shortcuts in Chromium against a scratch vault (first time: bunx playwright install chromium)
bun run fixtures:diff   # regenerate the golden git diffs in test/fixtures/diffs after changing a case
bun run typecheck       # backend and frontend
bun run mcp:smoke       # exercises all 6 MCP tools against a scratch fixture vault
bun run build && bun run start   # production build of the backend, served on Bun
bun run build:frontend  # production build of the browser UI into frontend/dist
```

Outside Docker, Vite serves on http://localhost:17114, with Express on 4000 behind it. The usual way to run VaultView is the Docker instance below, which hot-reloads too. The two can't run at the same time, because both use port 17114.

## Deploying (Docker + Tailscale Service)

VaultView runs as **one Docker container in dev mode**. The repo is bind-mounted, so a saved change is live right away, with no rebuild: Vite hot-reloads the UI and nodemon restarts the backend. Its port (17114) is published on loopback only, and the host's Tailscale exposes it as `svc:vault` → `https://vault.<tailnet>.ts.net` (see `docs/ARCHITECTURE.md` §3–4).

```bash
# .env (git-ignored): VAULT_HOST_PATH=<path to the vault checkout>, VAULTVIEW_HOST_PORT=17114
docker compose up -d --build        # first start, or after a Dockerfile change
docker compose restart              # after a dependency (package.json / bun.lock) change
docker compose logs -f              # watch the backend restart and Vite hot-update as you save
docker compose ps                   # should say (healthy)
curl http://127.0.0.1:17114/api/health
```

**App data.** VaultView's own state (the search palette's `usage.sqlite`) lives in the named volume `vaultview-data`, mounted at `/data` (`DATA_DIR`). It is never written into the vault, and a `DATA_DIR` inside the vault is refused at startup. On a host run, `DATA_DIR` defaults to `./data` (gitignored). To clear the rankings, run "Reset all rankings" from the palette (`>`), or `docker volume rm vaultview_vaultview-data` with the container stopped.

**Commit author.** The container has no git identity. Commits made through VaultView use `VAULT_GIT_AUTHOR_NAME` / `VAULT_GIT_AUTHOR_EMAIL` from `.env` if set. Otherwise they use the vault's own git config, and failing that `VaultView <vaultview@localhost>`. See `docs/SPECIFICATION.md` §4.3.

One-time host setup, on a machine tagged `tag:dev-service-host`:

```bash
tailscale serve --service=svc:vault --https=443 http://127.0.0.1:17114
```

**Surviving reboots.** Nothing needs a scheduled task:
- Tailscale runs as a Windows service, and the `serve` config is stored in Tailscale's own state.
- The container uses `restart: unless-stopped`, so it comes back whenever Docker comes back.
- Docker Desktop: **Settings → General → "Start Docker Desktop when you sign in to your computer"** must be on. Docker Desktop only starts after a user signs in, so after an unattended Windows Update reboot VaultView stays down until someone signs in.
- Tailscale (Windows): tray icon → **Preferences → "Run unattended"** keeps the tailnet connection up when no one is signed in.

## Data source

VaultView reads and writes the AgentVault vault (a git repository) directly — mounted as a workspace volume in Docker, or pointed at the local path in dev. It does not duplicate AgentVault's metadata/lifecycle standard; it enforces the one already documented in the vault itself.
