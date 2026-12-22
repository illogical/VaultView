import { z } from "zod";

// Shared Zod schemas per docs/SPECIFICATION.md §3 — imported by both REST
// routes and MCP tools. Never redefine these per transport.

export const OkfStatus = z.enum(["draft", "stable", "deprecated"]);

export const VaultStatus = z.enum([
  "review",
  "active-reference",
  "superseded",
  "archived",
]);

export const ControlledTag = z.enum([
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

export const SourceRef = z.object({
  id: z.string(),
  resource: z.string().url(),
  title: z.string(),
});

export const GeneratedRef = z.object({
  by: z.string(),
  at: z.string().datetime(),
});

export const CreateFileInput = z.object({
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
  pathOverride: z.string().optional(),
});

export const ReplaceFileInput = z.object({
  path: z.string(),
  content: z.string(),
});

export const ReadFileInput = z.object({
  path: z.string(),
});

export const ListTreeInput = z.object({
  path: z.string().optional(),
});

// REST-only query for GET /api/vault/tree (the MCP tool keeps ListTreeInput).
// gitStatus=false skips the git status scan, so the browser can show the tree
// at once and add the dots from GET /api/vault/git/status afterwards.
export const ListTreeQuery = ListTreeInput.extend({
  gitStatus: z.enum(["true", "false"]).optional(),
});

// Per-file git state, matching DevPlanner Doc Manager's final model
// (docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md §A3):
// staged-new = first-time add (no HEAD version); modified-staged = staged
// changes plus further unstaged edits.
export const GitState = z.enum([
  "clean",
  "modified",
  "staged",
  "staged-new",
  "modified-staged",
  "untracked",
]);

export const FileRecord = z.object({
  path: z.string(),
  frontmatter: z.record(z.string(), z.unknown()),
  body: z.string(),
  gitStatus: GitState.optional(),
});

export const GitStatusInput = z.object({
  path: z.string().optional(),
});

export const GitStatusEntry = z.object({
  path: z.string(),
  status: GitState,
});

export const GitDiffInput = z.object({
  path: z.string(),
  ref: z.string().optional(),
});

export const GitDiffMode = z.enum(["working", "staged"]);

// REST-only extension of GitDiffInput (the MCP vault_git_diff schema stays
// GitDiffInput): mode=staged diffs HEAD→index instead of HEAD→working tree.
// context=full returns the whole file as context, so the UI can rebuild both
// sides for its side-by-side viewer from one unified diff.
export const GitDiffQuery = GitDiffInput.extend({
  mode: GitDiffMode.default("working"),
  context: z.enum(["full"]).optional(),
});

export const GitDiffResult = z.object({
  path: z.string(),
  ref: z.string(),
  diff: z.string(),
  mode: GitDiffMode.optional(),
});

// Single-file git write operations (REST only — not exposed as MCP tools).
export const GitPathInput = z.object({
  path: z.string().min(1),
});

export const GitCommitInput = z.object({
  path: z.string().min(1),
  message: z.string().trim().min(1, "Commit message is required").max(10_000),
});

export const GitOpResult = z.object({
  path: z.string(),
  state: GitState,
});

export const GitCommitResult = GitOpResult.extend({
  commit: z.string(), // full SHA of the new commit
  message: z.string(),
});

// Lenient human-editor save (PUT /api/vault/file/raw). Content is written
// verbatim; frontmatter problems are reported, never enforced.
export const RawSaveInput = z.object({
  path: z.string().min(1),
  content: z.string(),
  expectedMtimeMs: z.number().int().nonnegative().optional(),
});

export const FrontmatterWarning = z.object({
  field: z.string(),
  message: z.string(),
});

export const RawSaveResult = z.object({
  path: z.string(),
  mtimeMs: z.number().int(), // pass back as expectedMtimeMs on the next save
  lineEndings: z.enum(["lf", "crlf"]), // as written; follows the file's existing style
  gitStatus: GitState.optional(), // omitted only if git itself failed after a successful write
  frontmatterWarnings: z.array(FrontmatterWarning),
});

export type OkfStatusT = z.infer<typeof OkfStatus>;
export type VaultStatusT = z.infer<typeof VaultStatus>;
export type ControlledTagT = z.infer<typeof ControlledTag>;
export type CreateFileInputT = z.infer<typeof CreateFileInput>;
export type ReplaceFileInputT = z.infer<typeof ReplaceFileInput>;
export type ReadFileInputT = z.infer<typeof ReadFileInput>;
export type ListTreeInputT = z.infer<typeof ListTreeInput>;
export type FileRecordT = z.infer<typeof FileRecord>;
export type GitStatusInputT = z.infer<typeof GitStatusInput>;
export type GitStatusEntryT = z.infer<typeof GitStatusEntry>;
export type GitDiffInputT = z.infer<typeof GitDiffInput>;
export type GitDiffResultT = z.infer<typeof GitDiffResult>;
export type GitStateT = z.infer<typeof GitState>;
export type GitDiffModeT = z.infer<typeof GitDiffMode>;
export type GitOpResultT = z.infer<typeof GitOpResult>;
export type GitCommitResultT = z.infer<typeof GitCommitResult>;
export type RawSaveInputT = z.infer<typeof RawSaveInput>;
export type RawSaveResultT = z.infer<typeof RawSaveResult>;
export type FrontmatterWarningT = z.infer<typeof FrontmatterWarning>;
