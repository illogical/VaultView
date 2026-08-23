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

export const FileRecord = z.object({
  path: z.string(),
  frontmatter: z.record(z.string(), z.unknown()),
  body: z.string(),
  gitStatus: z.enum(["clean", "modified", "staged", "untracked"]).optional(),
});

export const GitStatusInput = z.object({
  path: z.string().optional(),
});

export const GitStatusEntry = z.object({
  path: z.string(),
  status: z.enum(["clean", "modified", "staged", "untracked"]),
});

export const GitDiffInput = z.object({
  path: z.string(),
  ref: z.string().optional(),
});

export const GitDiffResult = z.object({
  path: z.string(),
  ref: z.string(),
  diff: z.string(),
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
