import { readFile, stat, writeFile } from "node:fs/promises";
import type { RawSaveInputT, RawSaveResultT } from "../schemas/vault.schemas.js";
import {
  FileNotFoundError,
  InvalidPathError,
  ReservedFileError,
  collectFrontmatterIssues,
  isReservedFile,
  resolveVaultPath,
} from "./vault-file.service.js";
import { getFileGitState, resolveGitPath } from "./vault-git.service.js";
import { withVaultWriteLock } from "./vault-lock.js";

// Lenient human-editor save, plan §A9 / SPECIFICATION.md §4–§5. The strict
// agent path (replaceVaultFile / vault_replace_file) is untouched.

/** The file changed on disk since the editor loaded it (→ 409 STALE). */
export class FileChangedError extends Error {
  constructor(
    public readonly path: string,
    public readonly currentMtimeMs: number,
  ) {
    super(`File changed on disk since it was loaded: ${path}`);
  }
}

/** mtime as the API exposes it: whole milliseconds, so it round-trips through JSON exactly. */
async function mtimeMsOf(abs: string): Promise<number> {
  return Math.floor((await stat(abs)).mtimeMs);
}

export async function getVaultFileMtimeMs(vaultRoot: string, relPath: string): Promise<number> {
  return mtimeMsOf(resolveVaultPath(vaultRoot, relPath));
}

/**
 * Raw text plus the mtime the editor sends back as expectedMtimeMs. The mtime is
 * read first: if the file changes during the read, the saved mtime is older than
 * the text, so the next save fails with STALE instead of silently overwriting.
 */
export async function readVaultFileWithMtime(
  vaultRoot: string,
  relPath: string,
): Promise<{ content: string; mtimeMs: number }> {
  const abs = resolveVaultPath(vaultRoot, relPath);
  const mtimeMs = await mtimeMsOf(abs);
  const content = await readFile(abs, "utf8");
  return { content, mtimeMs };
}

/** A file's line-ending style, judged by its first line break (what editors do). */
function lineEndingsOf(text: string): "lf" | "crlf" {
  const firstBreak = text.indexOf("\n");
  return firstBreak > 0 && text[firstBreak - 1] === "\r" ? "crlf" : "lf";
}

/**
 * Writes `content` to an existing markdown file exactly as given, with one
 * exception: if the file on disk uses CRLF and the incoming content has no
 * CR at all (a browser textarea always yields LF), LF is converted to CRLF.
 * Otherwise every save from the editor would turn a CRLF Windows checkout
 * into a phantom git "modified" with an empty diff (pinned in
 * test/vault-git.write.test.ts). Content that contains any CR is written
 * untouched.
 *
 * Frontmatter is never rewritten (no `updated` bump) and never enforced:
 * problems come back as `frontmatterWarnings`.
 */
export async function saveRawVaultFile(vaultRoot: string, input: RawSaveInputT): Promise<RawSaveResultT> {
  const rel = resolveGitPath(vaultRoot, input.path); // traversal → PathTraversalError; root/.git → InvalidPathError
  if (isReservedFile(rel)) throw new ReservedFileError(rel);
  if (!rel.toLowerCase().endsWith(".md")) {
    throw new InvalidPathError(`The editor only saves markdown (.md) files: ${input.path}`);
  }
  const abs = resolveVaultPath(vaultRoot, rel);

  return withVaultWriteLock(vaultRoot, async () => {
    let existing: string;
    try {
      const info = await stat(abs);
      if (!info.isFile()) throw new InvalidPathError(`Path must name a file, not a folder: ${input.path}`);
      const current = Math.floor(info.mtimeMs);
      if (input.expectedMtimeMs !== undefined && input.expectedMtimeMs !== current) {
        throw new FileChangedError(rel, current);
      }
      existing = await readFile(abs, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") throw new FileNotFoundError(input.path);
      throw err;
    }

    const convertToCrlf = lineEndingsOf(existing) === "crlf" && !input.content.includes("\r");
    const toWrite = convertToCrlf ? input.content.replace(/\n/g, "\r\n") : input.content;
    await writeFile(abs, toWrite, "utf8");

    let gitStatus: RawSaveResultT["gitStatus"];
    try {
      gitStatus = await getFileGitState(vaultRoot, rel);
    } catch {
      gitStatus = undefined; // the save itself succeeded; don't report it as a failure
    }

    return {
      path: rel,
      mtimeMs: await mtimeMsOf(abs),
      lineEndings: convertToCrlf ? "crlf" : lineEndingsOf(toWrite),
      ...(gitStatus ? { gitStatus } : {}),
      frontmatterWarnings: collectFrontmatterIssues(input.content),
    };
  });
}
