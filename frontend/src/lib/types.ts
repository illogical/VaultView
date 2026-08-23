export type GitStatus = "clean" | "modified" | "staged" | "untracked";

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
