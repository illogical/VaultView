// Mirrors GitState in src/schemas/vault.schemas.ts (plan §A3).
export type GitStatus = "clean" | "modified" | "staged" | "staged-new" | "modified-staged" | "untracked";

export interface TreeNode {
  name: string;
  path: string;
  type: "file" | "folder";
  children?: TreeNode[];
  gitStatus?: GitStatus;
}

export interface FileRecord {
  path: string;
  frontmatter: Record<string, unknown>;
  body: string;
  gitStatus?: GitStatus;
}

export interface GitDiffResult {
  path: string;
  ref: string;
  diff: string;
}
