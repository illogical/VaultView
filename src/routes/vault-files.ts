import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Router } from "express";
import { config } from "../config/config.service.js";
import {
  CreateFileInput,
  ListTreeQuery,
  RawSaveInput,
  ReadFileInput,
  ReplaceFileInput,
} from "../schemas/vault.schemas.js";
import {
  FileExistsError,
  FileNotFoundError,
  FrontmatterParseError,
  InvalidPathError,
  MetadataValidationError,
  PathTraversalError,
  ReservedFileError,
  createVaultFile,
  listTree,
  readVaultFile,
  replaceVaultFile,
} from "../services/vault-file.service.js";
import { getFileGitState, getGitStatus, resolveGitPath } from "../services/vault-git.service.js";
import { readVaultFileWithMtime, saveRawVaultFile } from "../services/vault-raw-save.service.js";
import { sendKnownError } from "./http-errors.js";

export const vaultFilesRouter = Router();

type TreeList = ReturnType<typeof listTree>;

/**
 * Adds each file's mtimeMs (REST only; the MCP tree is unchanged). The stats
 * run in parallel after the walk: about 90 ms for 400 files in the container,
 * against about 700 ms one by one inside it (search-palette plan, decision 4).
 */
async function withMtimes(vaultRoot: string, nodes: TreeList): Promise<TreeList> {
  const files: { path: string; mtimeMs?: number }[] = [];
  const collect = (list: TreeList) => {
    for (const node of list) {
      if (node.type === "file") files.push(node);
      else if (node.children) collect(node.children);
    }
  };
  collect(nodes);
  await Promise.all(
    files.map(async (node) => {
      try {
        node.mtimeMs = Math.floor((await stat(join(vaultRoot, node.path))).mtimeMs);
      } catch {
        // Gone since the walk: leave it without a time.
      }
    }),
  );
  return nodes;
}

vaultFilesRouter.get("/tree", async (req, res) => {
  const parsed = ListTreeQuery.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid query", issues: parsed.error.issues });
  }
  try {
    // The browser never shows hidden (dot) entries; MCP's vault_list_tree still does.
    const tree = await withMtimes(config.vaultRoot, listTree(config.vaultRoot, parsed.data.path, { includeHidden: false }));
    if (parsed.data.gitStatus === "false") return res.json(tree);

    const entries = await getGitStatus(config.vaultRoot);
    const statusByPath = new Map(entries.map((e) => [e.path, e.status]));

    function annotate(nodes: ReturnType<typeof listTree>): unknown[] {
      return nodes.map((node) => ({
        ...node,
        children: node.children ? annotate(node.children) : undefined,
        gitStatus: node.type === "file" ? (statusByPath.get(node.path) ?? "clean") : undefined,
      }));
    }

    res.json(annotate(tree));
  } catch (err) {
    if (err instanceof PathTraversalError) return res.status(400).json({ error: err.message });
    throw err;
  }
});

vaultFilesRouter.get("/file", async (req, res) => {
  const parsed = ReadFileInput.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid query", issues: parsed.error.issues });
  }
  try {
    // Refuse .git internals before reading anything (resolveGitPath throws).
    resolveGitPath(config.vaultRoot, parsed.data.path, { allowRoot: true });
    const record = readVaultFile(config.vaultRoot, parsed.data.path);
    const status = await getFileGitState(config.vaultRoot, record.path);
    // mtimeMs and content are REST-only (the MCP vault_read_file output is
    // unchanged). The editor loads content (the raw text, frontmatter included)
    // and sends mtimeMs back as expectedMtimeMs on PUT /file/raw.
    const { content, mtimeMs } = await readVaultFileWithMtime(config.vaultRoot, record.path);
    res.json({ ...record, gitStatus: status, mtimeMs, content });
  } catch (err) {
    if (err instanceof PathTraversalError || err instanceof InvalidPathError) {
      return res.status(400).json({ error: err.message });
    }
    if (err instanceof FileNotFoundError) return res.status(404).json({ error: err.message });
    throw err;
  }
});

vaultFilesRouter.post("/file", (req, res) => {
  const parsed = CreateFileInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid body", issues: parsed.error.issues });
  }
  try {
    const record = createVaultFile(config.vaultRoot, parsed.data);
    res.status(201).json(record);
  } catch (err) {
    if (err instanceof ReservedFileError) return res.status(403).json({ error: err.message });
    if (err instanceof PathTraversalError) return res.status(400).json({ error: err.message });
    if (err instanceof FileExistsError) return res.status(409).json({ error: err.message });
    if (err instanceof MetadataValidationError) {
      return res.status(400).json({ error: err.message, issues: [{ path: [err.field], message: err.message }] });
    }
    throw err;
  }
});

vaultFilesRouter.put("/file", (req, res) => {
  const parsed = ReplaceFileInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid body", issues: parsed.error.issues });
  }
  try {
    const record = replaceVaultFile(config.vaultRoot, parsed.data);
    res.json(record);
  } catch (err) {
    if (err instanceof ReservedFileError) return res.status(403).json({ error: err.message });
    if (err instanceof PathTraversalError) return res.status(400).json({ error: err.message });
    if (err instanceof FileNotFoundError) return res.status(404).json({ error: err.message });
    if (err instanceof FrontmatterParseError) return res.status(422).json({ error: err.message });
    if (err instanceof MetadataValidationError) {
      return res.status(400).json({ error: err.message, issues: [{ path: [err.field], message: err.message }] });
    }
    throw err;
  }
});

// Lenient save for the human editor (plan §A9). Content is written as-is
// (line endings follow the file's existing style), `updated` is never
// rewritten, and frontmatter problems come back as warnings, not errors.
// Agents keep using the strict PUT /file above.
vaultFilesRouter.put("/file/raw", async (req, res) => {
  const parsed = RawSaveInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid body", issues: parsed.error.issues });
  }
  try {
    res.json(await saveRawVaultFile(config.vaultRoot, parsed.data));
  } catch (err) {
    if (!sendKnownError(res, err)) throw err;
  }
});
