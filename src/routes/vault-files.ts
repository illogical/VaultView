import { Router } from "express";
import { config } from "../config/config.service.js";
import {
  CreateFileInput,
  ListTreeInput,
  ReadFileInput,
  ReplaceFileInput,
} from "../schemas/vault.schemas.js";
import {
  FileExistsError,
  FileNotFoundError,
  FrontmatterParseError,
  MetadataValidationError,
  PathTraversalError,
  ReservedFileError,
  createVaultFile,
  listTree,
  readVaultFile,
  replaceVaultFile,
} from "../services/vault-file.service.js";
import { getGitStatus } from "../services/vault-git.service.js";

export const vaultFilesRouter = Router();

function annotateTreeWithGitStatus(vaultRoot: string) {
  const entries = getGitStatus(vaultRoot);
  const statusByPath = new Map(entries.map((e) => [e.path, e.status]));
  return statusByPath;
}

vaultFilesRouter.get("/tree", (req, res) => {
  const parsed = ListTreeInput.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid query", issues: parsed.error.issues });
  }
  try {
    const tree = listTree(config.vaultRoot, parsed.data.path);
    const statusByPath = annotateTreeWithGitStatus(config.vaultRoot);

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

vaultFilesRouter.get("/file", (req, res) => {
  const parsed = ReadFileInput.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid query", issues: parsed.error.issues });
  }
  try {
    const record = readVaultFile(config.vaultRoot, parsed.data.path);
    const statusEntries = getGitStatus(config.vaultRoot, parsed.data.path);
    const status = statusEntries.find((e) => e.path === record.path)?.status ?? "clean";
    res.json({ ...record, gitStatus: status });
  } catch (err) {
    if (err instanceof PathTraversalError) return res.status(400).json({ error: err.message });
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
