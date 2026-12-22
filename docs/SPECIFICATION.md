# Specification

This document is the concrete contract layer for VaultView's MVP: REST route shapes, MCP tool shapes, the metadata-enforcement algorithm, the HomeBase adapter contract, and the agent-skill contract. `ARCHITECTURE.md` decides *how the project is built*; this document decides *what it exposes*. Read `ARCHITECTURE.md`, `DESIGN.md`, and `docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md` first — this doc does not repeat decisions already made there, only makes them concrete enough to implement against.

## 1. Overview

VaultView is a small web app + REST API + MCP server that lets a human (over Tailnet) or a coding agent (via MCP or REST) browse, view, create, and replace markdown documents in the **AgentVault** Obsidian vault, with git status and compare/diff built in as one integrated feature. It enforces AgentVault's existing metadata standard on every write rather than requiring callers to hand-write frontmatter. MVP scope, decisions already made, and what's deferred are defined in the handoff (§2–§3) and `ARCHITECTURE.md` §6 — not restated in full here except where a rule needs to be cited to justify a schema or validation choice below.

## 2. Data model: the AgentVault metadata profile

Source of truth: `AgentVault/20-Knowledge/workflows/2026-04-12_artifact-lifecycle-and-templates.md`. VaultView implements this profile; it does not define its own. The profile itself is AgentVault's own conventions layered on top of **Open Knowledge Format v0.2** (mandatory `type`; recommended `title`/`description`/`tags`/`created`/`updated`; OKF is deliberately silent on a fixed tag taxonomy, which is why AgentVault adds its own controlled vocabulary).

### 2.1 Frontmatter fields

| Field | Required | Notes |
|---|---|---|
| `type` | Yes | Non-empty string. OKF's only mandatory field. |
| `title` | Yes (AgentVault profile) | |
| `description` | Yes | One sentence. |
| `tags` | Yes | 2–5 entries, all from the controlled vocabulary (§2.2). |
| `created` | Yes | ISO date (`YYYY-MM-DD`), derived by VaultView on create, never caller-supplied. |
| `updated` | Yes | ISO date, derived by VaultView on every create/replace. |
| `status` | Yes | OKF lifecycle value: `draft` \| `stable` \| `deprecated`. |
| `owner` | Yes | Free text (e.g. `"Matt / Agent"`). |
| `vault_status` | Optional | Richer local state: `review`, `active-reference`, `superseded`, `archived`. |
| `sources` | Optional | Array of `{ id, resource, title }`. Required (truthfully) for source-derived artifacts. |
| `generated` | Optional | `{ by, at }` — required (truthfully) when the producer/version is known, e.g. an agent-authored artifact. |
| `verified` | Optional | Added only after a real verification event. |
| `stale_after` | Optional | Only when there's a defensible review date. |
| `related` | Optional | Array of Markdown links (portable graph edges — see §2.5). |

Rules VaultView must enforce, not just document:
- Refuse to write a file without parseable YAML frontmatter and a non-empty `type`.
- Omit optional families rather than inventing placeholder values (never write `sources: []` or a fabricated `generated.by`).
- `created`/`updated` are always server-derived, never accepted from the caller, so they can't drift from actual write time.

### 2.2 Controlled tag vocabulary

Closed list — reject any tag not in this list rather than silently dropping it or accepting an unlisted value:

- **Context/domain:** `Work`, `Project`, `Learning`, `Family`, `Inspiration`, `Career`, `Health`, `Food`, `Shopping`, `Travel`, `Video Game`, `Movie`, `TV Show`, `Book`
- **Document nature:** `Resource`, `Workflow`, `Checklist`, `Draft`, `Plan`, `Summary`, `Prompt`, `Notes`, `Comparison`, `Snippet`, `Config`, `Command`, `Template`, `Utility`
- **Action/triage:** `Customize`, `Appointment`, `Favorite`, `To Do`, `Review`, `Read Later`, `Watch Later`, `Follow Up`, `Research`, `Update`, `Test`, `Improve`, `Tip`, `Shortcut`, `Reminder`, `Action Required`, `Avoid`
- **Technical/domain focus:** `Data Science`, `Machine Learning`, `Generative AI`, `Design`, `UX`, `Productivity`, `Prompt Engineering`, `Programming`
- **Engineering/operations:** `Software`, `Deployment`, `Debugging`, `Testing`, `Optimization`, `Integration`, `API`, `Automation`

### 2.3 Filenames

Timestamp-first: `YYYY-MM-DD_slug.md` for ordinary concepts, `YYYY-MM-DD_HH-MM-SS_slug.md` for inbox/daily/idea-style artifacts. VaultView derives the filename from `title` (slugified) and the current date/time unless `pathOverride` is given.

### 2.4 Folder routing / promotion targets

| Stage | Folder | Use for |
|---|---|---|
| Draft / active reference | `00-Inbox/` | Early planning, working notes, current working agreements — default target unless the caller signals a promoted destination. |
| Promoted | `10-Projects/{project}/` | Project-specific plans and decisions. |
| Promoted | `20-Knowledge/{instructions\|software\|workflows}/` | Durable workflow instructions, reusable knowledge. |
| Promoted | `30-Ideas/{topic}/` | Future exploration ideas worth keeping. |
| Archived | `99-Archive/` | Superseded/outdated content. |

VaultView's default routing on create: `00-Inbox/` unless `pathOverride` is given. VaultView does not guess a project/topic/knowledge-subfolder on the caller's behalf — a caller that wants a promoted location must pass `pathOverride`.

### 2.5 Reserved files and link format

- `index.md` and `log.md` are reserved navigation/history files — the create/replace API must refuse to write to any path ending in these names. Subdirectory `index.md` files never carry concept frontmatter; only a bundle-root `index.md` may declare `okf_version: "0.2"`, and VaultView must not attempt to enforce concept frontmatter on it.
- Graph edges between concepts use standard Markdown links (`[text](path/to/file.md)`) as the portable OKF-compatible format. Obsidian wikilinks may appear but are not what VaultView should generate or require.

## 3. Zod schemas

Defined once in `src/schemas/vault.schemas.ts` and imported by both REST routes and MCP tools — never redefined per transport.

```ts
const OkfStatus = z.enum(["draft", "stable", "deprecated"]);

const VaultStatus = z.enum(["review", "active-reference", "superseded", "archived"]);

const ControlledTag = z.enum([
  // Context/domain
  "Work", "Project", "Learning", "Family", "Inspiration", "Career", "Health",
  "Food", "Shopping", "Travel", "Video Game", "Movie", "TV Show", "Book",
  // Document nature
  "Resource", "Workflow", "Checklist", "Draft", "Plan", "Summary", "Prompt",
  "Notes", "Comparison", "Snippet", "Config", "Command", "Template", "Utility",
  // Action/triage
  "Customize", "Appointment", "Favorite", "To Do", "Review", "Read Later",
  "Watch Later", "Follow Up", "Research", "Update", "Test", "Improve", "Tip",
  "Shortcut", "Reminder", "Action Required", "Avoid",
  // Technical/domain focus
  "Data Science", "Machine Learning", "Generative AI", "Design", "UX",
  "Productivity", "Prompt Engineering", "Programming",
  // Engineering/operations
  "Software", "Deployment", "Debugging", "Testing", "Optimization",
  "Integration", "API", "Automation",
]);

const SourceRef = z.object({
  id: z.string(),
  resource: z.string().url(),
  title: z.string(),
});

const GeneratedRef = z.object({
  by: z.string(),
  at: z.string().datetime(),
});

const CreateFileInput = z.object({
  type: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  tags: z.array(ControlledTag).min(2).max(5),
  body: z.string(),
  status: OkfStatus.default("draft"),
  owner: z.string().default("Matt / Agent"),
  vaultStatus: VaultStatus.optional(),
  sources: z.array(SourceRef).optional(),
  generated: GeneratedRef.optional(),
  pathOverride: z.string().optional(), // relative to vault root; still subject to reserved-file and path-traversal checks
});

const ReplaceFileInput = z.object({
  path: z.string(), // relative to vault root
  content: z.string(), // full file content including frontmatter; re-parsed and re-validated server-side
});

const ReadFileInput = z.object({
  path: z.string(),
});

const ListTreeInput = z.object({
  path: z.string().optional(), // subfolder; defaults to vault root
});

// Per-file git state (§4.2 maps porcelain XY codes onto it).
const GitState = z.enum([
  "clean", "modified", "staged",
  "staged-new",       // first-time add: staged, no HEAD version exists
  "modified-staged",  // staged changes plus further unstaged edits on top
  "untracked",
]);

const FileRecord = z.object({
  path: z.string(),
  frontmatter: z.record(z.string(), z.unknown()),
  body: z.string(),
  gitStatus: GitState.optional(),
});
// REST GET /api/vault/file additionally returns `mtimeMs: number` (integer ms),
// sent back as `expectedMtimeMs` on PUT /api/vault/file/raw, and `content: string`
// (the raw file text, frontmatter included, for the editor). MCP vault_read_file returns neither.

const GitStatusInput = z.object({
  path: z.string().optional(), // single file, or whole-vault status if omitted
});

const GitStatusEntry = z.object({
  path: z.string(),
  status: GitState,
});

const GitDiffInput = z.object({
  path: z.string(),
  ref: z.string().optional(), // defaults to comparing working tree against HEAD
});

const GitDiffMode = z.enum(["working", "staged"]);

// REST-only extension; MCP vault_git_diff keeps GitDiffInput.
const GitDiffQuery = GitDiffInput.extend({
  mode: GitDiffMode.default("working"), // working: ref→working tree; staged: ref→index
  context: z.enum(["full"]).optional(), // full: the whole file as context (git diff --unified=1000000)
});

const GitDiffResult = z.object({
  path: z.string(),
  ref: z.string(),
  diff: z.string(), // unified diff text
  mode: GitDiffMode.optional(), // present on REST responses; absent from MCP
});

// Single-file git writes (REST only).
const GitPathInput = z.object({ path: z.string().min(1) });

const GitCommitInput = z.object({
  path: z.string().min(1),
  message: z.string().trim().min(1).max(10_000),
});

const GitOpResult = z.object({ path: z.string(), state: GitState });

const GitCommitResult = GitOpResult.extend({
  commit: z.string(),  // full SHA of the new commit
  message: z.string(), // trimmed message as committed
});

// Lenient human-editor save (REST only).
const RawSaveInput = z.object({
  path: z.string().min(1),
  content: z.string(),
  expectedMtimeMs: z.number().int().nonnegative().optional(),
});

const FrontmatterWarning = z.object({ field: z.string(), message: z.string() });

const RawSaveResult = z.object({
  path: z.string(),
  mtimeMs: z.number().int(),
  lineEndings: z.enum(["lf", "crlf"]),
  gitStatus: GitState.optional(), // omitted only if git failed after a successful write
  frontmatterWarnings: z.array(FrontmatterWarning),
});
```

## 4. REST API

Vault routes are mounted under `/api/vault`; the usage routes (§4.5) under `/api/usage`. All request bodies/query params validated against the Zod schemas in §3; a validation failure returns `400` with the Zod error formatted as `{ error: string, issues: ZodIssue[] }`.

| Method | Path | Input | Output | Notes |
|---|---|---|---|---|
| `GET` | `/api/vault/tree` | `ListTreeQuery` (query): `ListTreeInput` plus optional `gitStatus=true\|false` | folder/file tree; each file annotated with git status unless `gitStatus=false`, and with `mtimeMs` (integer ms; REST only, the MCP tree has none) | Read-only, no auth needed for status. The mtimes come from one parallel stat pass after the walk (~90 ms for 400 files in Docker); the search palette uses them for its "modified" boost and "Changed this week". Hidden entries (names starting with `.`) are left out; they still open by path through `GET /file`. `gitStatus=false` skips the whole-vault status scan (~1.5 s in Docker): the browser shows the tree at once and adds dots from `GET /git/status`. |
| `GET` | `/api/vault/file` | `ReadFileInput` (query) | `FileRecord` + `mtimeMs` + `content` | `404` if not found; `400` on path traversal (`..` segments, absolute paths escaping vault root) or a `.git` path. `mtimeMs` (integer ms) is what the editor sends back as `expectedMtimeMs`. `content` is the raw file text (frontmatter included, CRLF kept), which the editor edits and sends back as `content`. The mtime is read before the text, so a write during the read makes the next save return `409 STALE` rather than overwrite it. |
| `POST` | `/api/vault/file` | `CreateFileInput` (body) | `FileRecord` (the written file) | `409` if the derived/overridden path already exists; `400` if `pathOverride` targets a reserved file or escapes the vault root; enforces §5's algorithm. |
| `PUT` | `/api/vault/file` | `ReplaceFileInput` (body) | `FileRecord` | `404` if path doesn't exist (replace targets an existing file only — use `POST` to create); `400` if the new content's frontmatter fails validation or targets a reserved file; `422` if frontmatter is unparseable. |
| `PUT` | `/api/vault/file/raw` | `RawSaveInput` (body) | `RawSaveResult` | **Lenient human-editor save** (§5). Writes `content` as given, never rewrites `updated`, reports frontmatter problems as `frontmatterWarnings` instead of rejecting. `400` traversal/`.git`/non-`.md`/folder target; `403` reserved file; `404` missing file (creation stays `POST`); `409 STALE` (`{ currentMtimeMs }`) if `expectedMtimeMs` is given and the file's mtime differs. |
| `GET` | `/api/vault/git/status` | `GitStatusInput` (query) | `GitStatusEntry[]` | Backed by `git status --porcelain=v1 -z --untracked-files=all` (§4.2); only non-clean files are listed. No credentials required. |
| `GET` | `/api/vault/git/diff` | `GitDiffQuery` (query) | `GitDiffResult` | `mode=working` (default): `ref`→working tree; `mode=staged`: `ref`→index (`git diff --cached`). `context=full` returns every unchanged line as context, so a client can rebuild both whole sides (the UI's side-by-side viewer uses it); any other `context` value is `400`. `ref` defaults to `HEAD`; it must not start with `-` and must resolve to a commit, else `400 INVALID_REF`. Diffing against a remote ref requires the SSH-mounted credentials (`ARCHITECTURE.md` §5.4). |
| `POST` | `/api/vault/git/stage` | `GitPathInput` (body) | `GitOpResult` | `git add -- <path>`. Idempotent. |
| `POST` | `/api/vault/git/unstage` | `GitPathInput` (body) | `GitOpResult` | `git restore --staged -- <path>` (`git rm --cached` when HEAD doesn't exist yet). Keeps the working tree. Idempotent. |
| `POST` | `/api/vault/git/discard` | `GitPathInput` (body) | `GitOpResult` | `git restore --worktree -- <path>`: drops **unstaged** changes only. `403` for reserved files. `409` for untracked or nothing to discard. |
| `POST` | `/api/vault/git/commit` | `GitCommitInput` (body) | `GitCommitResult` | `git commit --only -m <message> -- <path>`: commits exactly that file's staged content; other staged files stay staged. `409` unless the file is `staged`/`staged-new`. |
| `GET` | `/api/health` | none | `{ status: "ok" \| "degraded", vaultReachable: boolean, gitUsable: boolean }` | `200` when the vault root exists and git works against it, `503` otherwise. Used by the container `HEALTHCHECK`. Outside `/api/vault`. |

Any other `/api/*` path returns `404` JSON `{ error: "Not found" }`. In production every non-API path serves the built frontend (`FRONTEND_DIST`) with SPA fallback to `index.html`, so client routes like `/view?path=…` deep-link correctly.

Common error cases across write routes: reserved-file overwrite attempt (`index.md`/`log.md`, matched case-insensitively) → `403`; invalid tag / invalid status enum value → `400` with the offending field named in `issues`.

### 4.1 Error bodies for the git routes and the raw save

Errors are `{ error: string, code: string, ... }`:

| Status | `code` | When | Extra fields |
|---|---|---|---|
| `400` | `INVALID_PATH` | Path escapes the vault root, names the vault root, or touches `.git` (any case); raw save: target isn't a `.md` file | |
| `400` | `INVALID_REF` | Diff `ref` starts with `-` or doesn't resolve to a commit | |
| `400` | (none) | Zod validation failure: `{ error, issues }`, e.g. a blank commit message | `issues` |
| `403` | `RESERVED_FILE` | `discard` or raw save on `index.md`/`log.md` | |
| `404` | `NOT_FOUND` | Path is neither on disk nor known to git | |
| `409` | `NOTHING_STAGED` | `commit` when the file is `clean`, `modified` or `untracked` | `path`, `state` |
| `409` | `UNSTAGED_CHANGES` | `commit` when the file is `modified-staged` (stage or discard the rest first) | `path`, `state` |
| `409` | `UNTRACKED` | `discard` on an untracked file. It has no committed copy, so VaultView refuses to delete it | `path`, `state` |
| `409` | `NOTHING_TO_DISCARD` | `discard` when the file has no unstaged changes | `path`, `state` |
| `409` | `STALE` | Raw save with an `expectedMtimeMs` that no longer matches | `path`, `currentMtimeMs` |
| `503` | `GIT_LOCKED` | Another process held `.git/index.lock` through ~1.5 s of retries; header `Retry-After: 1` | |
| `500` | `GIT_ERROR` | Any other git failure | |

### 4.2 Git state model and operation rules

`git status --porcelain=v1 -z --untracked-files=all` output is parsed by position, never trimmed. Trimming turns `" M"` into `"M "`, which misreports an unstaged edit as staged (DevPlanner Doc Manager doc 11). `-z` keeps paths with spaces and non-ASCII names unquoted. `-uall` lists files inside new untracked folders instead of collapsing them to `folder/`.

| XY | State |
|---|---|
| `??` | `untracked` |
| X and Y both non-space (`MM`, `AM`, `AD`, …) | `modified-staged` |
| `A␠` | `staged-new` |
| any other non-space X, Y space | `staged` |
| X space, Y non-space | `modified` |
| not listed | `clean` |

| Op | Allowed from | Result |
|---|---|---|
| stage | any (no-op when `clean`/`staged`/`staged-new`) | `untracked`→`staged-new`, `modified`→`staged`, `modified-staged`→`staged`/`staged-new` |
| unstage | any (no-op when nothing is staged) | `staged`→`modified`, `staged-new`→`untracked`, `modified-staged`→`modified` |
| discard | `modified`, `modified-staged` | `modified`→`clean`, `modified-staged`→`staged`/`staged-new` |
| commit | `staged`, `staged-new` | →`clean` |

Rules common to every git route:
- Paths are resolved against the vault root. Escaping it, naming the root itself (for writes), or any `.git` segment is `400`.
- Responses echo the normalized vault-relative POSIX path.
- git runs with `--literal-pathspecs`, so `*.md` or `:(top)` is a literal file name and can never widen an operation.
- Reads run with `GIT_OPTIONAL_LOCKS=0`, so status never takes `index.lock`.
- Every write (`stage`/`unstage`/`discard`/`commit`, and the raw save) runs under a per-vault in-process lock. The state check and the git command are atomic with respect to other VaultView requests.
- If another process holds `index.lock`, writes retry with backoff, then return `503 GIT_LOCKED`.
- Reserved files: `stage`/`unstage`/`commit` are allowed, because they record content and never change it. `discard` is refused because it rewrites the file.

### 4.3 Commit author

The production container has no git identity configured. Name and email are each resolved in this order:
1. `VAULT_GIT_AUTHOR_NAME` / `VAULT_GIT_AUTHOR_EMAIL` (env or `.env`)
2. the vault's effective git config (`user.name` / `user.email`), so a host dev run commits as the developer
3. `VaultView` / `vaultview@localhost`

The resolved identity is used for both author and committer, passed as `GIT_AUTHOR_*`/`GIT_COMMITTER_*` env vars on the commit process. VaultView never writes it to any git config.

### 4.4 Client routes (browser UI)

The SPA owns these paths. The server serves `index.html` for them (§4, SPA fallback), so each can be deep-linked:

| Route | Query | Page |
|---|---|---|
| `/view` | `path` (vault-relative `.md` file) | Rendered markdown, git badge, link to the editor |
| `/editor` | `path` | Raw text editor with live preview, Ctrl+S save, unsaved-changes guard, STALE recovery |
| `/diff` | `path`, `mode=working\|staged` | Diff against HEAD, side by side (JetBrains-style) or unified (`mode` picks working tree or index); only the modes the file's state allows are offered. Fetched with `context=full` |

Every page shows the file's git panel (stage, unstage, discard, commit). Commit is offered only for `staged` and `staged-new`, and discard only for `modified` and `modified-staged`. The UI rules are the same as the §4.2 operation rules. Untracked files never get a discard action. A warning is shown for `modified-staged`. The status badge is refreshed from each save and git response, and polled every 30 s while the tab is visible.

Ctrl/⌘+K opens the search palette over any page (files and `>` commands), Ctrl/⌘+P opens it for files only. It has no route of its own; opening a file from it keeps the current page type (Ctrl/⌘+Enter: `/editor`).

### 4.5 Usage routes (search palette ranking)

How often Matt opens and edits each file, for the search palette (`docs/features/2026-12-22-search-palette-and-usage-ranking.md`). Only the browser UI calls these: agent writes (`PUT /api/vault/file`, MCP) never record usage, and there is no MCP tool. Stored with `bun:sqlite` (WAL) in `<DATA_DIR>/usage.sqlite`: a `usage` row per file (score, views, edits, last use) and an `events` log kept 90 days.

| Method | Path | Input | Output | Notes |
|---|---|---|---|---|
| `POST` | `/api/usage/events` | body `{ path, kind: "view" \| "edit" }` | `{ path, score, lastAt }` | A view weighs 1, an edit 3. `score ← score·2^(−Δt/14 d) + weight`. A repeat of the same path and kind within 5 minutes is merged (no change). `400` bad body; `400 INVALID_PATH` traversal; `404 NOT_FOUND` if the file doesn't exist. |
| `GET` | `/api/usage` | none | `{ now, files: [{ path, score, views, edits, lastAt, count30d, weeks }] }` | `score` is decayed to `now`. `count30d`: events in the last 30 days. `weeks`: events per week for the last 5 weeks, oldest first. |
| `DELETE` | `/api/usage` | query `path` (optional) | `{ reset: n }` | Forgets one file (row and events), or everything when `path` is omitted. |

All three return `503 USAGE_UNAVAILABLE` when the store can't open: not running on Bun (vitest under Node), or `DATA_DIR` inside the vault.

**What counts (client rules, `frontend/src/lib/usage-intent.ts`).** An open from the palette or the Recent list counts as a view at once; any other open only after 10 s on the file. A successful editor save counts as an edit. Each kind counts at most once per visit.

**Ranking (`frontend/src/lib/palette-model.ts`).** Results sort by match tier (0 exact name, 1 name prefix, 2 contiguous in the name, 3 contiguous in the path, 4 subsequence in the name, 5 subsequence in the path), then by rank = decayed usage score + a modified boost (`2·2^(−age/7 d)` from the tree's `mtimeMs`), then by match score. Usage never lifts a result into a better tier.

## 5. Metadata enforcement algorithm

Implemented in `vault-file.service.ts`, called by both the REST routes and the MCP tools — never duplicated.

**On create (`POST /api/vault/file` / `vault_create_file`):**
1. Validate input against `CreateFileInput`.
2. If `pathOverride` given: resolve it relative to vault root, reject if it escapes the root or targets `index.md`/`log.md`.
3. Else: derive filename as `{today's date}_{slugify(title)}.md`, target folder `00-Inbox/`.
4. Reject if the resolved path already exists (create is not upsert).
5. Set `created` = `updated` = today's date (server clock, UTC).
6. Assemble frontmatter: `type`, `title`, `description`, `tags`, `created`, `updated`, `status`, `owner`, plus any provided optional families (`vault_status`, `sources`, `generated`) — omit families not provided, never fabricate them.
7. Validate the assembled frontmatter's `tags` against the controlled vocabulary and `status` against `OkfStatus` (redundant with input validation but re-checked here as the last gate before write, since this is the only place a write actually happens).
8. Write file (frontmatter + `body`) to disk; return the resulting `FileRecord`.

**On replace (`PUT /api/vault/file` / `vault_replace_file`):**
1. Validate input against `ReplaceFileInput`.
2. Resolve `path`, reject if it escapes vault root or targets a reserved file, `404` if it doesn't already exist.
3. Parse YAML frontmatter out of `content`; `422` if unparseable or `type` is missing/empty.
4. Validate `tags`/`status` the same way as create step 7.
5. Set `updated` = today's date, regardless of what the caller's `content` says (never trust caller-supplied `updated`); preserve the caller's `created` value from the parsed content (replace doesn't change original creation date).
6. Write the full content (with the corrected `updated`) to disk; return the resulting `FileRecord`.

**On raw save (`PUT /api/vault/file/raw`, REST only, for the human editor):** human edits are never blocked by metadata. Agents keep the strict replace above.
1. Validate input against `RawSaveInput`.
2. Resolve `path`. Reject traversal, the vault root, `.git` paths and non-`.md` targets (`400`) and reserved files (`403`).
3. Inside the per-vault write lock (§4.2): `404` if the file doesn't exist. If `expectedMtimeMs` is given and differs from `floor(stat.mtimeMs)`, return `409 STALE` with `currentMtimeMs` and write nothing.
4. Write `content` exactly as given. It is not re-serialized, `updated` is not touched, and key order and spacing are kept. **One exception:** if the existing file's first line break is CRLF and `content` contains no `\r`, `\n` is written as `\r\n`. A browser textarea always produces LF, and an LF rewrite of a CRLF checkout under `core.autocrlf=true` is a phantom git "modified" with an empty diff. Content that contains any `\r` is written untouched.
5. Return `RawSaveResult`:
   - `mtimeMs`: for the next save
   - `lineEndings`: as written
   - `gitStatus`: the file's state after the write
   - `frontmatterWarnings`: the same checks as replace steps 3–4, run in report-only mode (`frontmatter`: missing block or unparseable YAML; `type`; `tags`; `status`). `[]` when compliant.

## 6. MCP tools

1:1 mirror of the REST routes, same Zod schemas, defined in `src/mcp/tools.ts`, each tool's handler calling the identical service function the REST route calls (per `ARCHITECTURE.md` §5.2 — no second implementation):

| Tool | Mirrors | Input schema | Output schema |
|---|---|---|---|
| `vault_tree` | `GET /api/vault/tree` | `ListTreeInput` | tree structure, hidden (`.`) entries included, no git status (agents need `.agents/skills`; the REST route hides them for the browser) |
| `vault_read_file` | `GET /api/vault/file` | `ReadFileInput` | `FileRecord` |
| `vault_create_file` | `POST /api/vault/file` | `CreateFileInput` | `FileRecord` |
| `vault_replace_file` | `PUT /api/vault/file` | `ReplaceFileInput` | `FileRecord` |
| `vault_git_status` | `GET /api/vault/git/status` | `GitStatusInput` | `GitStatusEntry[]` |
| `vault_git_diff` | `GET /api/vault/git/diff` | `GitDiffInput` | `GitDiffResult` |

**REST-only by design (2026-12-22, Phase 3c):** the git write routes (`stage`/`unstage`/`discard`/`commit`), the lenient `PUT /api/vault/file/raw`, the diff `mode` and `context` parameters and `GET /api/vault/file`'s `mtimeMs` are for the human UI and have no MCP tools. The agent surface stays the six tools above with unchanged inputs. Its outputs differ in one additive way: `vault_git_status` (and any `gitStatus`) can now report `staged-new` and `modified-staged` (§4.2). Agents write through the metadata-enforcing tools; committing stays a human decision.

MCP tool descriptions (the text an agent sees when deciding whether to call the tool) should state the metadata-enforcement behavior explicitly — e.g. `vault_create_file`'s description should say it validates tags against a controlled vocabulary and will reject unknown tags, so an agent doesn't need to trial-and-error discover this.

## 7. HomeBase adapter contract (retired 2026-12-21)

> **Retired:** HomeBase is being retired, so VaultView will not ship this adapter. It deploys as a standalone container and Tailscale Service instead (`docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md`). The contract below is kept for history only.

Per handoff §5.6, VaultView exports a default factory matching HomeBase's `CreateHostedApplication` contract (`c:\LocalDev\Projects\HomeBase\src\contracts\hostedApplication.ts`):

```ts
export default function createVaultViewAdapter(
  options: HostedApplicationOptions
): HostedApplication {
  // options: { applicationId, repositoryRoot, basePath, hostOrigin, dataPath, config, logger }
  // options.config carries: vault workspace path, git auth settings (from adapterConfig)
  return {
    contractVersion: HOSTED_CONTRACT_VERSION,
    router: vaultViewRouter, // the same Express router the REST API in §4 is mounted on, under basePath
    staticAssets: { directory: builtFrontendDir, spaFallback: true },
    async getStatus() {
      // "ready" once vault path is reachable (fs.access) and `git` is on PATH and usable in that dir
      // "degraded" otherwise (vault mount missing, git auth broken)
    },
    async initialize() {
      // optional: verify vault path exists, verify `git` on PATH
    },
    // getActiveWork() optional — e.g. "writing 20-Knowledge/... " while a create/replace is in flight
  };
}
```

`router` is literally the same router mounting the §4 REST routes — the adapter does not reimplement or proxy them, it exposes them. See `HomeBase/test/fixtures/adapters/routes/index.ts` for the minimal shape to model against.

## 8. Agent skill contract

VaultView ships at least one Claude Code skill (`/skills/vaultview-writer/SKILL.md`, drafted alongside this spec) whose job is to make any coding-agent session that touches AgentVault already compliant with §2–§5 before it calls anything. The skill must guarantee:

- **Prefer VaultView over raw file writes.** An agent with filesystem access to AgentVault should still call `vault_create_file`/`vault_replace_file` (MCP) or the REST equivalents, not hand-write a file, because VaultView is what derives the correct filename/folder/`created`/`updated` and validates tags/status.
- **Search before create.** Use `vault_tree`/`vault_read_file` to check for an existing canonical concept before creating a new one (lifecycle doc rule 7) — prefer updating over duplicating.
- **Correct `type`/`tags`/`status` selection**, drawing tags only from §2.2's closed list.
- **Template awareness**: which of the three body templates (Implementation Plan, Research Notes, Summary/Status Report — full templates in the lifecycle doc) fits the artifact being written, and start the `body` from that shape.
- **Promotion-stage awareness**: default new artifacts to `draft`/`00-Inbox/` unless the artifact clearly belongs to a project/knowledge/idea destination already, in which case pass `pathOverride` per §2.4's routing table.
- **Never target `index.md`/`log.md`** via the generic write tools.

This contract is binding on the skill's content — if REST/MCP tool names or schemas change during Phases 2–3 of `TASKS.md`, the skill must be updated to match (tracked as a `TASKS.md` Phase 6 item).

## 9. Out of scope for MVP

Restated from the handoff (§3, §8) and `ARCHITECTURE.md` §6 for self-consistency — these are not re-decided here:
- WebSocket-based live updates (poll/reload for MVP).
- Diff/patch-based editing (full-replace only).
- LMApi/Ollama-driven automatic tagging or categorization.
- Registering VaultView in HomeBase's `config/homebase.json` (manual follow-up, not this project's code).
