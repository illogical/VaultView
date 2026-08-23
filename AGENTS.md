# Agent instructions for VaultView

Instructions for any coding assistant (Claude Code, Codex, or otherwise) working in this repository.

## Keep project docs current

- **README.md** — keep it accurate as features land: what VaultView does, current status, how to run it. Update it when the shape of the project changes, not just when asked.
- **docs/SPECIFICATION.md** — the source of truth for REST route contracts, MCP tool schemas, and the metadata/routing rules. Keep it in sync with what's actually implemented.
- **docs/TASKS.md** — the phased task checklist. Mark tasks complete here immediately after finishing them, not in a later batch.

## Plan before you build

- **Never start implementation before a plan document exists.** Every non-trivial feature needs a written implementation plan in `/docs/features/` before any code is written.
- Bug fixes get a plan in `/docs/fixes/` when the fix is non-trivial (more than a one-line change or touches more than one file). Trivial fixes don't need a plan doc.
- Use AgentVault's own templates (Implementation Plan, Research Notes, Summary/Status Report — see `docs/plans/handoffs/2026-08-23-vaultview-kickoff-handoff.md` §4) as structural patterns where relevant, and HomeBase's `docs/plans/YYYY-MM-DD-title.md` naming convention for dated plan/handoff docs.
- After a plan is written and implementation is complete, update `docs/TASKS.md` to reflect what was finished, and update `docs/SPECIFICATION.md` if the implementation changed or clarified any contract.

## Architecture

Read `docs/ARCHITECTURE.md` before making structural decisions — it defines the tech baseline, repo layout, Docker pattern, and VaultView-specific service/routing design, and doubles as the template for future HomeBase sibling projects. Don't diverge from it without a documented reason.
