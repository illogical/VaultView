import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import matter from "gray-matter";
import {
  ControlledTag,
  OkfStatus,
  type CreateFileInputT,
  type FileRecordT,
  type FrontmatterWarningT,
  type ReplaceFileInputT,
} from "../schemas/vault.schemas.js";

export class PathTraversalError extends Error {
  constructor(path: string) {
    super(`Path escapes vault root: ${path}`);
  }
}

export class ReservedFileError extends Error {
  constructor(path: string) {
    super(`Refusing to write reserved file: ${path}`);
  }
}

/** A path that stays inside the vault but isn't a valid target (vault root, `.git/…`, a folder, a non-markdown file). */
export class InvalidPathError extends Error {}

export class FileExistsError extends Error {
  constructor(path: string) {
    super(`File already exists: ${path}`);
  }
}

export class FileNotFoundError extends Error {
  constructor(path: string) {
    super(`File not found: ${path}`);
  }
}

export class FrontmatterParseError extends Error {}

export class MetadataValidationError extends Error {
  constructor(
    message: string,
    public readonly field: string,
  ) {
    super(message);
  }
}

const RESERVED_FILENAMES = new Set(["index.md", "log.md"]);

export interface TreeNode {
  name: string;
  path: string;
  type: "file" | "folder";
  children?: TreeNode[];
}

/** Resolves `relPath` against `vaultRoot`, rejecting anything that escapes the root. */
export function resolveVaultPath(vaultRoot: string, relPath: string): string {
  const absoluteRoot = resolve(vaultRoot);
  const target = resolve(absoluteRoot, relPath);
  if (target === absoluteRoot) return target;
  const rel = relative(absoluteRoot, target);
  const escapes = rel.startsWith("..") || rel.split(sep).includes("..") || !target.startsWith(absoluteRoot + sep);
  if (escapes) throw new PathTraversalError(relPath);
  return target;
}

export function isReservedFile(relPath: string): boolean {
  const base = relPath.split(/[\\/]/).pop() ?? "";
  // Case-insensitive: on Windows (and a Windows bind mount) INDEX.md *is* index.md.
  return RESERVED_FILENAMES.has(base.toLowerCase());
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "untitled";
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function toRelative(vaultRoot: string, absolutePath: string): string {
  return relative(resolve(vaultRoot), absolutePath).split(sep).join("/");
}

export interface ListTreeOptions {
  /**
   * Include names starting with "." (`.agents`, `.obsidian`, `.gitignore`).
   * Default true: MCP agents see everything. The browser's REST route passes
   * false. `.git` is always skipped.
   */
  includeHidden?: boolean;
}

export function listTree(vaultRoot: string, subPath?: string, options: ListTreeOptions = {}): TreeNode[] {
  const includeHidden = options.includeHidden ?? true;
  const startAbs = subPath ? resolveVaultPath(vaultRoot, subPath) : resolve(vaultRoot);
  if (!existsSync(startAbs)) return [];

  function walk(dirAbs: string): TreeNode[] {
    const entries = readdirSync(dirAbs, { withFileTypes: true })
      .filter((e) => e.name !== ".git" && (includeHidden || !e.name.startsWith(".")))
      .sort((a, b) => a.name.localeCompare(b.name));

    const nodes: TreeNode[] = [];
    for (const entry of entries) {
      const entryAbs = join(dirAbs, entry.name);
      const entryRel = toRelative(vaultRoot, entryAbs);
      if (entry.isDirectory()) {
        nodes.push({ name: entry.name, path: entryRel, type: "folder", children: walk(entryAbs) });
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        nodes.push({ name: entry.name, path: entryRel, type: "file" });
      }
    }
    return nodes;
  }

  return walk(startAbs);
}

export function readVaultFile(vaultRoot: string, relPath: string): FileRecordT {
  const absPath = resolveVaultPath(vaultRoot, relPath);
  if (!existsSync(absPath) || !statSync(absPath).isFile()) {
    throw new FileNotFoundError(relPath);
  }
  const raw = readFileSync(absPath, "utf8");
  const parsed = matter(raw);
  const frontmatter = parsed.data as Record<string, unknown>;
  normalizeDateFields(frontmatter);
  return {
    path: toRelative(vaultRoot, absPath),
    frontmatter,
    body: parsed.content.replace(/^\n/, ""),
  };
}

/**
 * gray-matter's default YAML engine (js-yaml) parses unquoted ISO date
 * strings like `2026-01-01` into JS Date objects. VaultView's contract is
 * plain `YYYY-MM-DD` strings, so normalize created/updated back after every
 * parse — otherwise they'd round-trip as full ISO datetimes on write.
 */
function normalizeDateFields(frontmatter: Record<string, unknown>): void {
  for (const key of ["created", "updated"]) {
    const value = frontmatter[key];
    if (value instanceof Date) {
      frontmatter[key] = value.toISOString().slice(0, 10);
    }
  }
}

// One validator, two modes: the strict agent path (create/replace) throws
// the first issue; the lenient human-editor save (vault-raw-save.service.ts)
// reports every issue as a warning and writes anyway.
const MSG_UNPARSEABLE = "Unparseable YAML frontmatter";
const MSG_NO_FRONTMATTER = "No YAML frontmatter block";
const MSG_TYPE = "Frontmatter is missing a non-empty 'type'";
const MSG_TAGS = "Invalid tags: must be 2-5 entries from the controlled vocabulary";
const MSG_STATUS = "Invalid status: must be draft, stable, or deprecated";

function typeIssue(frontmatter: Record<string, unknown>): FrontmatterWarningT | undefined {
  const type = frontmatter["type"];
  return typeof type === "string" && type.trim() !== "" ? undefined : { field: "type", message: MSG_TYPE };
}

function tagAndStatusIssues(frontmatter: Record<string, unknown>): FrontmatterWarningT[] {
  const issues: FrontmatterWarningT[] = [];
  if (!ControlledTag.array().min(2).max(5).safeParse(frontmatter["tags"]).success) {
    issues.push({ field: "tags", message: MSG_TAGS });
  }
  if (!OkfStatus.safeParse(frontmatter["status"]).success) {
    issues.push({ field: "status", message: MSG_STATUS });
  }
  return issues;
}

function assertValidTagsAndStatus(frontmatter: Record<string, unknown>): void {
  const first = tagAndStatusIssues(frontmatter)[0];
  if (first) throw new MetadataValidationError(first.message, first.field);
}

/**
 * Report-only run of the same checks replace enforces: YAML parses, a
 * non-empty `type`, 2–5 controlled-vocabulary tags, an OKF `status`.
 * Returns [] for a compliant document; never throws.
 */
export function collectFrontmatterIssues(content: string): FrontmatterWarningT[] {
  // matter.test() checks for an opening `---` fence. (`parsed.matter` is not
  // reliable: gray-matter leaves it undefined on cached and empty inputs.)
  if (!matter.test(content)) return [{ field: "frontmatter", message: MSG_NO_FRONTMATTER }];
  let parsed: matter.GrayMatterFile<string>;
  try {
    parsed = matter(content);
  } catch {
    return [{ field: "frontmatter", message: MSG_UNPARSEABLE }];
  }
  const frontmatter = parsed.data as Record<string, unknown>;
  const type = typeIssue(frontmatter);
  return [...(type ? [type] : []), ...tagAndStatusIssues(frontmatter)];
}

export function createVaultFile(vaultRoot: string, input: CreateFileInputT): FileRecordT {
  let relPath: string;
  if (input.pathOverride) {
    if (isReservedFile(input.pathOverride)) throw new ReservedFileError(input.pathOverride);
    resolveVaultPath(vaultRoot, input.pathOverride); // throws on traversal
    relPath = input.pathOverride;
  } else {
    relPath = join("00-Inbox", `${todayIsoDate()}_${slugify(input.title)}.md`).split(sep).join("/");
  }

  const absPath = resolveVaultPath(vaultRoot, relPath);
  if (existsSync(absPath)) throw new FileExistsError(relPath);

  const today = todayIsoDate();
  const frontmatter: Record<string, unknown> = {
    type: input.type,
    title: input.title,
    description: input.description,
    tags: input.tags,
    created: today,
    updated: today,
    status: input.status,
    owner: input.owner,
  };
  if (input.vaultStatus !== undefined) frontmatter["vault_status"] = input.vaultStatus;
  if (input.sources !== undefined) frontmatter["sources"] = input.sources;
  if (input.generated !== undefined) frontmatter["generated"] = input.generated;

  assertValidTagsAndStatus(frontmatter);

  mkdirSync(dirname(absPath), { recursive: true });
  const fileContent = matter.stringify(input.body, frontmatter);
  writeFileSync(absPath, fileContent, "utf8");

  return {
    path: toRelative(vaultRoot, absPath),
    frontmatter,
    body: input.body,
  };
}

export function replaceVaultFile(vaultRoot: string, input: ReplaceFileInputT): FileRecordT {
  if (isReservedFile(input.path)) throw new ReservedFileError(input.path);
  const absPath = resolveVaultPath(vaultRoot, input.path);
  if (!existsSync(absPath) || !statSync(absPath).isFile()) {
    throw new FileNotFoundError(input.path);
  }

  let parsed: matter.GrayMatterFile<string>;
  try {
    parsed = matter(input.content);
  } catch {
    throw new FrontmatterParseError(MSG_UNPARSEABLE);
  }
  const frontmatter = parsed.data as Record<string, unknown>;
  normalizeDateFields(frontmatter);
  if (typeIssue(frontmatter)) throw new FrontmatterParseError(MSG_TYPE);

  assertValidTagsAndStatus(frontmatter);

  frontmatter["updated"] = todayIsoDate();
  // frontmatter.created is preserved as-is from the submitted content.

  const fileContent = matter.stringify(parsed.content.replace(/^\n/, ""), frontmatter);
  writeFileSync(absPath, fileContent, "utf8");

  return {
    path: toRelative(vaultRoot, absPath),
    frontmatter,
    body: parsed.content.replace(/^\n/, ""),
  };
}
