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

Defined once in `src/services/` (or a shared `src/schemas.ts`) and imported by both REST routes and MCP tools — never redefined per transport.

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

const FileRecord = z.object({
  path: z.string(),
  frontmatter: z.record(z.string(), z.unknown()),
  body: z.string(),
  gitStatus: z.enum(["clean", "modified", "staged", "untracked"]).optional(),
});

const GitStatusInput = z.object({
  path: z.string().optional(), // single file, or whole-vault status if omitted
});

const GitStatusEntry = z.object({
  path: z.string(),
  status: z.enum(["clean", "modified", "staged", "untracked"]),
});

const GitDiffInput = z.object({
  path: z.string(),
  ref: z.string().optional(), // defaults to comparing working tree against HEAD
});

const GitDiffResult = z.object({
  path: z.string(),
  ref: z.string(),
  diff: z.string(), // unified diff text
});
```

## 4. REST API

All routes mounted under `/api/vault`. All request bodies/query params validated against the Zod schemas in §3; a validation failure returns `400` with the Zod error formatted as `{ error: string, issues: ZodIssue[] }`.

| Method | Path | Input | Output | Notes |
|---|---|---|---|---|
| `GET` | `/api/vault/tree` | `ListTreeInput` (query) | folder/file tree, each file annotated with git status | Read-only, no auth needed for status. |
| `GET` | `/api/vault/file` | `ReadFileInput` (query) | `FileRecord` | `404` if not found; `400` on path traversal (`..` segments, absolute paths escaping vault root). |
| `POST` | `/api/vault/file` | `CreateFileInput` (body) | `FileRecord` (the written file) | `409` if the derived/overridden path already exists; `400` if `pathOverride` targets a reserved file or escapes the vault root; enforces §5's algorithm. |
| `PUT` | `/api/vault/file` | `ReplaceFileInput` (body) | `FileRecord` | `404` if path doesn't exist (replace targets an existing file only — use `POST` to create); `400` if the new content's frontmatter fails validation or targets a reserved file; `422` if frontmatter is unparseable. |
| `GET` | `/api/vault/git/status` | `GitStatusInput` (query) | `GitStatusEntry[]` | Backed by `git status --porcelain=v1`; no credentials required. |
| `GET` | `/api/vault/git/diff` | `GitDiffInput` (query) | `GitDiffResult` | Backed by `git diff`/`git show`; diffing against a remote ref requires the SSH-mounted credentials (`ARCHITECTURE.md` §5.4). |
| `GET` | `/api/health` | none | `{ status: "ok" \| "degraded", vaultReachable: boolean, gitUsable: boolean }` | `200` when the vault root exists and git works against it, `503` otherwise. Used by the container `HEALTHCHECK`. Outside `/api/vault`. |

Any other `/api/*` path returns `404` JSON `{ error: "Not found" }`. In production every non-API path serves the built frontend (`FRONTEND_DIST`) with SPA fallback to `index.html`, so client routes like `/view?path=…` deep-link correctly.

Common error cases across write routes: reserved-file overwrite attempt (`index.md`/`log.md`) → `403`; invalid tag / invalid status enum value → `400` with the offending field named in `issues`.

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

## 6. MCP tools

1:1 mirror of the REST routes, same Zod schemas, defined in `src/mcp/tools.ts`, each tool's handler calling the identical service function the REST route calls (per `ARCHITECTURE.md` §5.2 — no second implementation):

| Tool | Mirrors | Input schema | Output schema |
|---|---|---|---|
| `vault_tree` | `GET /api/vault/tree` | `ListTreeInput` | tree structure |
| `vault_read_file` | `GET /api/vault/file` | `ReadFileInput` | `FileRecord` |
| `vault_create_file` | `POST /api/vault/file` | `CreateFileInput` | `FileRecord` |
| `vault_replace_file` | `PUT /api/vault/file` | `ReplaceFileInput` | `FileRecord` |
| `vault_git_status` | `GET /api/vault/git/status` | `GitStatusInput` | `GitStatusEntry[]` |
| `vault_git_diff` | `GET /api/vault/git/diff` | `GitDiffInput` | `GitDiffResult` |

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
