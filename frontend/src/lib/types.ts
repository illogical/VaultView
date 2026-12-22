// Mirrors GitState in src/schemas/vault.schemas.ts (SPECIFICATION.md §4.2).
export type GitStatus = "clean" | "modified" | "staged" | "staged-new" | "modified-staged" | "untracked";

// Mirrors GitDiffMode: working = HEAD → working tree, staged = HEAD → index.
export type DiffMode = "working" | "staged";

export interface TreeNode {
  name: string;
  path: string;
  type: "file" | "folder";
  children?: TreeNode[];
  gitStatus?: GitStatus;
  /** Files only, from the REST tree (whole milliseconds). The search palette's "modified" boost. */
  mtimeMs?: number;
}

export interface FrontmatterWarning {
  field: string;
  message: string;
}

/** GET /api/vault/file (REST): the parsed record plus the editor's raw text and mtime. */
export interface VaultFile {
  path: string;
  frontmatter: Record<string, unknown>;
  body: string;
  gitStatus: GitStatus;
  mtimeMs: number;
  content: string;
}

export interface GitStatusEntry {
  path: string;
  status: GitStatus;
}

export interface GitDiffResult {
  path: string;
  ref: string;
  diff: string;
  mode?: DiffMode;
}

/** Result of stage / unstage / discard (SPECIFICATION.md §3 GitOpResult). */
export interface GitOpResult {
  path: string;
  state: GitStatus;
}

export interface GitCommitResult extends GitOpResult {
  commit: string;
  message: string;
}

/** One file in GET /api/usage (SPECIFICATION.md §4.5). `score` is decayed to the response's `now`. */
export interface UsageFileDto {
  path: string;
  score: number;
  views: number;
  edits: number;
  lastAt: number;
  count30d: number;
  weeks: number[];
}

export interface UsageListDto {
  now: number;
  files: UsageFileDto[];
}

/** PUT /api/vault/file/raw response (SPECIFICATION.md §3 RawSaveResult). */
export interface RawSaveResult {
  path: string;
  mtimeMs: number;
  lineEndings: "lf" | "crlf";
  gitStatus?: GitStatus;
  frontmatterWarnings: FrontmatterWarning[];
}
