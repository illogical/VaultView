import { spawnSync } from "node:child_process";
import { config } from "../config/config.service.js";
import type { GitDiffResultT, GitStatusEntryT } from "../schemas/vault.schemas.js";

export class GitCommandError extends Error {
  constructor(
    public readonly command: string[],
    public readonly stderr: string,
  ) {
    super(`git ${command.join(" ")} failed: ${stderr}`);
  }
}

function runGit(vaultRoot: string, args: string[]): string {
  const result = spawnSync(config.gitBin, args, {
    cwd: vaultRoot,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new GitCommandError(args, result.stderr ?? "");
  }
  return result.stdout ?? "";
}

function statusFromPorcelainCode(code: string): GitStatusEntryT["status"] {
  if (code === "??") return "untracked";
  const indexChar = code[0] ?? " ";
  const worktreeChar = code[1] ?? " ";
  if (indexChar !== " ") return "staged";
  if (worktreeChar !== " ") return "modified";
  return "clean";
}

/**
 * Runs `git status --porcelain=v1`, optionally scoped to a path. Only
 * returns entries git actually reports (i.e. non-clean files) — callers
 * annotating a full tree should treat any path absent from this list as
 * clean.
 */
export function getGitStatus(vaultRoot: string, path?: string): GitStatusEntryT[] {
  const args = ["status", "--porcelain=v1"];
  if (path) args.push("--", path);
  const output = runGit(vaultRoot, args);

  return output
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      const code = line.slice(0, 2);
      const rawPath = line.slice(3).trim();
      // Renames appear as "old -> new"; use the new path.
      const arrowIndex = rawPath.indexOf(" -> ");
      const filePath = arrowIndex === -1 ? rawPath : rawPath.slice(arrowIndex + 4);
      return { path: filePath, status: statusFromPorcelainCode(code) };
    });
}

/**
 * Diffs `path` against `ref` (default: working tree vs HEAD).
 */
export function getGitDiff(vaultRoot: string, path: string, ref?: string): GitDiffResultT {
  const resolvedRef = ref ?? "HEAD";
  const diff = runGit(vaultRoot, ["diff", resolvedRef, "--", path]);
  return { path, ref: resolvedRef, diff };
}

export function isGitUsable(vaultRoot: string): boolean {
  const result = spawnSync(config.gitBin, ["rev-parse", "--is-inside-work-tree"], {
    cwd: vaultRoot,
    encoding: "utf8",
  });
  return result.status === 0;
}
