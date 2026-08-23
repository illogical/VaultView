---
name: vaultview-writer
description: Create or update documents in the AgentVault Obsidian vault via VaultView, enforcing AgentVault's OKF-based metadata standard (frontmatter fields, controlled tag vocabulary, folder routing, reserved files).
---

# VaultView writer

Use this skill any time you (a coding agent) want to create a new document, or update an existing one, in the **AgentVault** vault. It exists so you don't have to re-derive AgentVault's metadata conventions from scratch or hand-write frontmatter — VaultView's API enforces them, and this skill tells you how to call it correctly.

Full contract: `docs/SPECIFICATION.md` in the VaultView repo (§2 data model, §5 enforcement algorithm, §8 this contract). This skill restates the parts you need to act correctly; it does not redefine them — if this file and `SPECIFICATION.md` ever disagree, `SPECIFICATION.md` is authoritative and this file is stale.

> **Status note:** this skill was drafted before VaultView's REST/MCP implementation landed. Tool names below (`vault_create_file` etc.) are the *intended* contract from `SPECIFICATION.md` §6. If a call fails because the tool doesn't exist yet or has a different signature, fall back to reading `SPECIFICATION.md` directly and treat this as still-in-progress.

## Golden rule: don't hand-write files into the vault

Even if you have direct filesystem access to AgentVault, prefer calling VaultView (MCP tools if available, otherwise its REST API) over writing the file yourself. VaultView is what:
- derives the correct timestamp-first filename and target folder
- stamps `created`/`updated` correctly
- validates `tags` against the controlled vocabulary and `status` against the OKF lifecycle values
- refuses to clobber reserved files

A hand-written file skips all of that silently.

## Step 1 — search before you create

Before creating a new document, check whether an existing canonical concept already covers it:
- `vault_tree` (or `GET /api/vault/tree`) to browse the relevant area
- `vault_read_file` (or `GET /api/vault/file`) to check a candidate file's content

If new material strengthens, corrects, or supersedes an existing concept, **update it** (`vault_replace_file`) rather than creating a duplicate.

## Step 2 — pick `type`, `tags`, and `status`

- `type`: a short non-empty string describing the document's kind (e.g. `workflow`, `research`, `plan`). No fixed enum — pick something consistent with similar existing documents you found in Step 1.
- `tags`: 2–5 entries, **only** from this closed list — do not invent a tag, and do not pass anything not on this list (VaultView will reject it):
  - **Context/domain:** `Work`, `Project`, `Learning`, `Family`, `Inspiration`, `Career`, `Health`, `Food`, `Shopping`, `Travel`, `Video Game`, `Movie`, `TV Show`, `Book`
  - **Document nature:** `Resource`, `Workflow`, `Checklist`, `Draft`, `Plan`, `Summary`, `Prompt`, `Notes`, `Comparison`, `Snippet`, `Config`, `Command`, `Template`, `Utility`
  - **Action/triage:** `Customize`, `Appointment`, `Favorite`, `To Do`, `Review`, `Read Later`, `Watch Later`, `Follow Up`, `Research`, `Update`, `Test`, `Improve`, `Tip`, `Shortcut`, `Reminder`, `Action Required`, `Avoid`
  - **Technical/domain focus:** `Data Science`, `Machine Learning`, `Generative AI`, `Design`, `UX`, `Productivity`, `Prompt Engineering`, `Programming`
  - **Engineering/operations:** `Software`, `Deployment`, `Debugging`, `Testing`, `Optimization`, `Integration`, `API`, `Automation`
- `status`: one of `draft`, `stable`, `deprecated` (OKF lifecycle values). New artifacts you're producing right now are almost always `draft`.

## Step 3 — pick a body template

Match the artifact you're producing to one of these three shapes (full templates with all required sections live in AgentVault's own lifecycle doc, `20-Knowledge/workflows/2026-04-12_artifact-lifecycle-and-templates.md` — read it directly if you need the exact section list):

| Template | Use when |
|---|---|
| **Implementation Plan** | Defining how a feature, bugfix, workflow change, or technical improvement should be executed. Sections: Objective, Scope, Assumptions/Context, Affected Files/Systems, High-Level Tasks, Verification, Risks/Follow-ups. |
| **Research Notes** | Exploring options, comparing approaches, collecting references, understanding an unfamiliar system. Sections: Question/Goal, Findings, Alternatives Considered, Recommendation, Open Questions, Sources/Citations, Recommended Next Action. |
| **Summary / Status Report** | Summarizing a completed task, or recording current state of ongoing work, for handoff to a human or future agent. Two modes: completed-task summary (Objective, What Changed, Decisions Made, Verification, What Was Learned, Follow-up) or rolling status snapshot (Current State, Progress Since Last Update, Decisions Made, Risks/Blockers, Verification/Evidence, Next Recommended Step). |

If none fit well, it's fine to write a plain document — just still carry correct frontmatter.

## Step 4 — pick a destination

Default: leave `pathOverride` unset. VaultView routes new drafts to `00-Inbox/` with `status: draft` by default — this is almost always correct for anything you're producing mid-task.

Only pass `pathOverride` when the artifact's long-term home is already obvious:

| Destination | Use for |
|---|---|
| `10-Projects/{project}/` | Project-specific plans and decisions |
| `20-Knowledge/{instructions\|software\|workflows}/` | Durable workflow instructions, reusable knowledge |
| `30-Ideas/{topic}/` | Future exploration ideas worth keeping |
| `99-Archive/` | Superseding/archiving something outdated (do this as a separate move/replace, not on first create) |

Never target `index.md` or `log.md` through the generic create/replace calls — these are reserved navigation/history files and VaultView will refuse the write anyway.

## Step 5 — call VaultView

Prefer MCP tools when available in your session:
- `vault_create_file({ type, title, description, tags, body, status?, owner?, pathOverride? })` for a new document
- `vault_replace_file({ path, content })` for a full-content update to an existing document — you must supply the *entire* file including frontmatter; VaultView re-validates it (full-replace-only, no diff/patch editing)

If MCP tools aren't available, use the equivalent REST calls (`POST`/`PUT /api/vault/file`) — see `SPECIFICATION.md` §4 for exact request/response shapes.

## Common mistakes this skill exists to prevent

- Inventing a tag that isn't in the controlled vocabulary (Step 2) — VaultView rejects it, but catching it yourself saves a round trip.
- Hand-writing `created`/`updated` — these are always server-derived; don't try to set them yourself.
- Creating a duplicate of an existing concept instead of updating it (Step 1).
- Writing directly to `index.md` or `log.md`.
- Using `vault_replace_file` with partial content — it's full-replace only; assemble the complete file (frontmatter + body) before calling it.
