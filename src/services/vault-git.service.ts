import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { config } from "../config/config.service.js";
import type {
  GitCommitResultT,
  GitDiffModeT,
  GitDiffResultT,
  GitOpResultT,
  GitStateT,
  GitStatusEntryT,
} from "../schemas/vault.schemas.js";
import {
  FileNotFoundError,
  InvalidPathError,
  ReservedFileError,
  isReservedFile,
  resolveVaultPath,
  toRelative,
} from "./vault-file.service.js";
import { withVaultWriteLock } from "./vault-lock.js";

// Design: docs/features/2026-12-21-bun-editor-git-ui-standalone-deploy.md §A1–A8.

export const DEFAULT_GIT_AUTHOR_NAME = "VaultView";
export const DEFAULT_GIT_AUTHOR_EMAIL = "vaultview@localhost";

export class GitCommandError extends Error {
  constructor(
    public readonly command: string[],
    public readonly stderr: string,
    public readonly exitCode: number | null,
  ) {
    super(`git ${command.join(" ")} failed: ${stderr.trim()}`);
  }
}

/** The file's current state doesn't allow the requested operation (→ 409). */
export type GitStateErrorCode = "NOTHING_STAGED" | "UNSTAGED_CHANGES" | "NOTHING_TO_DISCARD" | "UNTRACKED";

export class GitStateError extends Error {
  constructor(
    public readonly code: GitStateErrorCode,
    message: string,
    public readonly path: string,
    public readonly state: GitStateT,
  ) {
    super(message);
  }
}

/** Another process still held `.git/index.lock` after all retries (→ 503). */
export class GitLockError extends Error {
  constructor(public readonly stderr: string) {
    super("The vault's git index is locked by another process (index.lock); try again shortly.");
  }
}

/** `ref` is unsafe or doesn't resolve to a commit (→ 400). */
export class InvalidRefError extends Error {
  constructor(ref: string) {
    super(`Invalid git ref: ${ref}`);
  }
}

export interface GitRunResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
}

interface RunGitOptions {
  /** Read-only commands skip optional locks so `git status` never takes index.lock. */
  readOnly?: boolean;
  /** Extra environment variables for this one invocation. */
  env?: Record<string, string>;
}

/**
 * Runs git asynchronously and resolves with its output whatever the exit
 * code; callers decide what a non-zero exit means. Never blocks the event
 * loop (the previous synchronous version capped the server at ~22 rps).
 *
 * `--literal-pathspecs` makes every path argument a literal file name, so
 * `*.md` or `:(top)` can never widen an operation beyond the one file.
 */
export function runGitRaw(vaultRoot: string, args: string[], options: RunGitOptions = {}): Promise<GitRunResult> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(config.gitBin, ["--literal-pathspecs", ...args], {
      cwd: vaultRoot,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        ...(options.readOnly ? { GIT_OPTIONAL_LOCKS: "0" } : {}),
        ...options.env,
      },
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.on("error", reject);
    child.on("close", (exitCode) => {
      resolvePromise({
        // Decode once at the end so a multi-byte UTF-8 character split across
        // chunks is never mangled.
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
        exitCode,
      });
    });
  });
}

async function runGit(vaultRoot: string, args: string[], options: RunGitOptions = {}): Promise<string> {
  const result = await runGitRaw(vaultRoot, args, options);
  if (result.exitCode !== 0) throw new GitCommandError(args, result.stderr, result.exitCode);
  return result.stdout;
}

/** Backoff schedule for an index.lock held by another process (~1.5 s total). */
export const INDEX_LOCK_RETRY_DELAYS_MS = [50, 100, 200, 400, 800];

function isIndexLockError(stderr: string): boolean {
  return stderr.includes("index.lock") && /File exists|Unable to create/i.test(stderr);
}

function isPathspecMismatch(stderr: string): boolean {
  return /pathspec .* did not match/i.test(stderr);
}

/** Runs an index-mutating git command, retrying while another process holds index.lock. */
async function runGitWrite(vaultRoot: string, args: string[], relPath: string, env?: Record<string, string>): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const result = await runGitRaw(vaultRoot, args, env ? { env } : {});
    if (result.exitCode === 0) return result.stdout;
    if (isIndexLockError(result.stderr)) {
      const delay = INDEX_LOCK_RETRY_DELAYS_MS[attempt];
      if (delay === undefined) throw new GitLockError(result.stderr);
      await new Promise((r) => setTimeout(r, delay));
      continue;
    }
    if (isPathspecMismatch(result.stderr)) throw new FileNotFoundError(relPath);
    throw new GitCommandError(args, result.stderr, result.exitCode);
  }
}

// ---------------------------------------------------------------------------
// Status parsing (§A2/§A3)
// ---------------------------------------------------------------------------

/** Maps a porcelain v1 XY code to VaultView's per-file state. */
export function stateFromPorcelainCode(xy: string): GitStateT {
  if (xy === "??") return "untracked";
  const x = xy[0] ?? " "; // index vs HEAD
  const y = xy[1] ?? " "; // working tree vs index
  const staged = x !== " " && x !== "?";
  const modified = y !== " " && y !== "?";
  if (staged && modified) return "modified-staged";
  if (staged) return x === "A" ? "staged-new" : "staged";
  if (modified) return "modified";
  return "clean";
}

/**
 * Parses `git status --porcelain=v1 -z` output. Each record is
 * `XY<space><path>\0`; a rename/copy (X or Y is R/C) is followed by one more
 * `\0`-terminated record holding the source path, which is skipped.
 *
 * Records are sliced by position and never trimmed. Trimming is the
 * DevPlanner doc-11 bug: `" M file".trim()` drops the leading space, the
 * code becomes `"M "`, and an unstaged edit is reported as staged.
 */
export function parsePorcelainZ(output: string): GitStatusEntryT[] {
  const records = output.split("\0");
  const entries: GitStatusEntryT[] = [];
  for (let i = 0; i < records.length; i++) {
    const record = records[i]!;
    if (record.length < 4) continue; // trailing empty split / malformed
    const xy = record.slice(0, 2);
    const path = record.slice(3);
    if (xy.includes("R") || xy.includes("C")) i++; // skip the source path record
    entries.push({ path, status: stateFromPorcelainCode(xy) });
  }
  return entries;
}

// ---------------------------------------------------------------------------
// Paths (§A4)
// ---------------------------------------------------------------------------

/**
 * Validates a caller-supplied path for git use and returns it normalized to
 * the vault-relative POSIX form git reports. Throws PathTraversalError for
 * anything escaping the vault root and InvalidPathError for `.git` internals
 * (and for the vault root itself unless `allowRoot`).
 */
export function resolveGitPath(vaultRoot: string, relPath: string, options: { allowRoot?: boolean } = {}): string {
  const abs = resolveVaultPath(vaultRoot, relPath);
  const rel = toRelative(vaultRoot, abs);
  if (rel === "") {
    if (options.allowRoot) return "";
    throw new InvalidPathError("Path must name a file inside the vault");
  }
  // `.git`, `.GIT`, and Windows' trailing-dot/space aliases like `.git.`
  if (rel.split("/").some((segment) => /^\.git[. ]*$/i.test(segment))) {
    throw new InvalidPathError(`Refusing to operate on git internals: ${relPath}`);
  }
  return rel;
}

// ---------------------------------------------------------------------------
// Read operations
// ---------------------------------------------------------------------------

const STATUS_ARGS = ["status", "--porcelain=v1", "-z", "--untracked-files=all"];

/**
 * Runs `git status --porcelain=v1 -z --untracked-files=all`, optionally
 * scoped to a path. Only returns entries git actually reports (non-clean
 * files); callers annotating a full tree treat any absent path as clean.
 * `-uall` lists files inside new untracked folders individually (plain
 * status collapses them to `folder/`).
 */
export async function getGitStatus(vaultRoot: string, path?: string): Promise<GitStatusEntryT[]> {
  const rel = path ? resolveGitPath(vaultRoot, path, { allowRoot: true }) : "";
  if (rel !== "") {
    return parsePorcelainZ(await runGit(vaultRoot, [...STATUS_ARGS, "--", rel], { readOnly: true }));
  }
  return wholeVaultStatus(vaultRoot);
}

/**
 * Whole-vault status calls that overlap share one git process: in Docker one
 * scan takes ~1.5 s, and the tree, git panel and MCP can ask at once. The
 * promise is dropped as soon as it settles, so a later call always runs git
 * again (no TTL, never stale).
 */
const inFlightStatus = new Map<string, Promise<GitStatusEntryT[]>>();

function wholeVaultStatus(vaultRoot: string): Promise<GitStatusEntryT[]> {
  const pending = inFlightStatus.get(vaultRoot);
  if (pending) return pending;
  const run = runGit(vaultRoot, STATUS_ARGS, { readOnly: true })
    .then(parsePorcelainZ)
    .finally(() => inFlightStatus.delete(vaultRoot));
  inFlightStatus.set(vaultRoot, run);
  return run;
}

/** State of one file (already normalized by resolveGitPath); "clean" when git reports nothing. */
export async function getFileGitState(vaultRoot: string, rel: string): Promise<GitStateT> {
  const entries = parsePorcelainZ(await runGit(vaultRoot, [...STATUS_ARGS, "--", rel], { readOnly: true }));
  const exact = entries.find((e) => e.path === rel);
  if (exact) return exact.status;
  // Case-insensitive filesystems (core.ignorecase) report the index's
  // spelling; a single-file pathspec can only ever produce one entry.
  if (entries.length === 1) return entries[0]!.status;
  return "clean";
}

async function headExists(vaultRoot: string): Promise<boolean> {
  const result = await runGitRaw(vaultRoot, ["rev-parse", "--verify", "--quiet", "HEAD"], { readOnly: true });
  return result.exitCode === 0;
}

async function assertValidRef(vaultRoot: string, ref: string): Promise<void> {
  // A leading "-" would be parsed as an option (e.g. --output=<file>).
  if (ref.length === 0 || ref.startsWith("-")) throw new InvalidRefError(ref);
  const result = await runGitRaw(vaultRoot, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { readOnly: true });
  if (result.exitCode !== 0) throw new InvalidRefError(ref);
}

/** Context lines asked for by `fullContext`: more than any vault note holds, so the whole file comes back. */
const FULL_CONTEXT_LINES = 1_000_000;

/**
 * Diffs `path` against `ref` (default HEAD). mode "working" (default) is
 * ref→working tree; mode "staged" is ref→index (`git diff --cached`).
 * With `fullContext`, every unchanged line comes back as context, so the
 * caller can rebuild both whole sides from the one diff.
 */
export async function getGitDiff(
  vaultRoot: string,
  path: string,
  ref?: string,
  mode?: GitDiffModeT,
  options: { fullContext?: boolean } = {},
): Promise<GitDiffResultT> {
  const rel = resolveGitPath(vaultRoot, path, { allowRoot: true });
  const resolvedRef = ref ?? "HEAD";
  await assertValidRef(vaultRoot, resolvedRef);
  const args = ["diff", "--no-color", "--no-ext-diff"];
  if (mode === "staged") args.push("--cached");
  if (options.fullContext) args.push(`--unified=${FULL_CONTEXT_LINES}`);
  args.push(resolvedRef, "--", rel === "" ? "." : rel);
  const diff = await runGit(vaultRoot, args, { readOnly: true });
  return mode === undefined ? { path, ref: resolvedRef, diff } : { path, ref: resolvedRef, diff, mode };
}

export async function isGitUsable(vaultRoot: string): Promise<boolean> {
  try {
    const result = await runGitRaw(vaultRoot, ["rev-parse", "--is-inside-work-tree"], { readOnly: true });
    return result.exitCode === 0;
  } catch {
    return false; // git binary missing / cwd unusable
  }
}

// ---------------------------------------------------------------------------
// Write operations (§A5) — single file, serialized per vault (§A7)
// ---------------------------------------------------------------------------

/**
 * Normalizes the path and rejects anything that isn't a file VaultView can
 * act on: a folder is invalid; a path that's neither on disk nor known to
 * git (e.g. a deleted tracked file) is 404.
 */
async function resolveWriteTarget(vaultRoot: string, path: string): Promise<{ rel: string; state: GitStateT }> {
  const rel = resolveGitPath(vaultRoot, path);
  const abs = resolveVaultPath(vaultRoot, rel);
  const onDisk = existsSync(abs);
  if (onDisk && !statSync(abs).isFile()) throw new InvalidPathError(`Path must name a file, not a folder: ${path}`);
  const state = await getFileGitState(vaultRoot, rel);
  if (!onDisk && state === "clean") throw new FileNotFoundError(path);
  return { rel, state };
}

/** `git add`: untracked → staged-new, modified → staged, modified-staged → staged/staged-new. Idempotent. */
export function stageFile(vaultRoot: string, path: string): Promise<GitOpResultT> {
  return withVaultWriteLock(vaultRoot, async () => {
    const { rel, state } = await resolveWriteTarget(vaultRoot, path);
    if (state === "untracked" || state === "modified" || state === "modified-staged") {
      await runGitWrite(vaultRoot, ["add", "--", rel], rel);
    }
    return { path: rel, state: await getFileGitState(vaultRoot, rel) };
  });
}

/**
 * Removes the file's staged changes, keeping the working tree as-is:
 * staged → modified, staged-new → untracked, modified-staged → modified.
 * Idempotent. Uses `git restore --staged` (doc 11 bug 3), or `git rm
 * --cached` in a repo with no commits yet, where HEAD doesn't resolve.
 */
export function unstageFile(vaultRoot: string, path: string): Promise<GitOpResultT> {
  return withVaultWriteLock(vaultRoot, async () => {
    const { rel, state } = await resolveWriteTarget(vaultRoot, path);
    if (state === "staged" || state === "staged-new" || state === "modified-staged") {
      if (await headExists(vaultRoot)) {
        await runGitWrite(vaultRoot, ["restore", "--staged", "--", rel], rel);
      } else {
        await runGitWrite(vaultRoot, ["rm", "--cached", "--quiet", "--", rel], rel);
      }
    }
    return { path: rel, state: await getFileGitState(vaultRoot, rel) };
  });
}

/**
 * Discards unstaged working-tree changes by restoring the file from the
 * index: modified → clean, modified-staged → staged/staged-new. Refuses
 * reserved files (it rewrites content) and untracked files (no committed
 * copy exists, so deleting one could not be undone).
 */
export function discardFile(vaultRoot: string, path: string): Promise<GitOpResultT> {
  return withVaultWriteLock(vaultRoot, async () => {
    const rel = resolveGitPath(vaultRoot, path);
    if (isReservedFile(rel)) throw new ReservedFileError(rel);
    const { state } = await resolveWriteTarget(vaultRoot, rel);
    if (state === "untracked") {
      throw new GitStateError(
        "UNTRACKED",
        "Untracked file has no committed version to restore; VaultView will not delete it",
        rel,
        state,
      );
    }
    if (state !== "modified" && state !== "modified-staged") {
      throw new GitStateError("NOTHING_TO_DISCARD", "File has no unstaged changes to discard", rel, state);
    }
    await runGitWrite(vaultRoot, ["restore", "--worktree", "--", rel], rel);
    return { path: rel, state: await getFileGitState(vaultRoot, rel) };
  });
}

async function gitConfigGet(vaultRoot: string, key: string): Promise<string> {
  const result = await runGitRaw(vaultRoot, ["config", "--get", key], { readOnly: true });
  return result.exitCode === 0 ? result.stdout.trim() : "";
}

/**
 * Commit identity (§A6), each field resolved independently:
 * VAULT_GIT_AUTHOR_NAME/EMAIL → the vault's effective git config →
 * "VaultView" / "vaultview@localhost".
 */
export async function resolveCommitIdentity(vaultRoot: string): Promise<{ name: string; email: string }> {
  const name = config.gitAuthorName || (await gitConfigGet(vaultRoot, "user.name")) || DEFAULT_GIT_AUTHOR_NAME;
  const email = config.gitAuthorEmail || (await gitConfigGet(vaultRoot, "user.email")) || DEFAULT_GIT_AUTHOR_EMAIL;
  return { name, email };
}

/**
 * Commits exactly the staged content of one file. Requires state staged or
 * staged-new: with nothing staged → NOTHING_STAGED; with unstaged edits on
 * top (modified-staged) → UNSTAGED_CHANGES, since committing would leave
 * them behind unnoticed (DevPlanner doc 11, bug 2). In those states the
 * working tree equals the index for this path, so `--only` commits the
 * staged content and leaves every other staged file staged.
 */
export function commitFile(vaultRoot: string, path: string, message: string): Promise<GitCommitResultT> {
  return withVaultWriteLock(vaultRoot, async () => {
    const { rel, state } = await resolveWriteTarget(vaultRoot, path);
    if (state === "modified-staged") {
      throw new GitStateError(
        "UNSTAGED_CHANGES",
        "File has unstaged changes on top of its staged changes; stage or discard them before committing",
        rel,
        state,
      );
    }
    if (state !== "staged" && state !== "staged-new") {
      throw new GitStateError("NOTHING_STAGED", "Nothing staged to commit for this file; stage it first", rel, state);
    }
    const trimmed = message.trim();
    const identity = await resolveCommitIdentity(vaultRoot);
    await runGitWrite(vaultRoot, ["commit", "--only", "--quiet", "-m", trimmed, "--", rel], rel, {
      GIT_AUTHOR_NAME: identity.name,
      GIT_AUTHOR_EMAIL: identity.email,
      GIT_COMMITTER_NAME: identity.name,
      GIT_COMMITTER_EMAIL: identity.email,
    });
    const commit = (await runGit(vaultRoot, ["rev-parse", "HEAD"], { readOnly: true })).trim();
    return { path: rel, state: await getFileGitState(vaultRoot, rel), commit, message: trimmed };
  });
}
