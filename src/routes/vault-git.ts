import { Router } from "express";
import { config } from "../config/config.service.js";
import { GitDiffInput, GitStatusInput } from "../schemas/vault.schemas.js";
import { PathTraversalError } from "../services/vault-file.service.js";
import { GitCommandError, getGitDiff, getGitStatus } from "../services/vault-git.service.js";

export const vaultGitRouter = Router();

vaultGitRouter.get("/status", (req, res) => {
  const parsed = GitStatusInput.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid query", issues: parsed.error.issues });
  }
  try {
    const entries = getGitStatus(config.vaultRoot, parsed.data.path);
    res.json(entries);
  } catch (err) {
    if (err instanceof GitCommandError) return res.status(500).json({ error: err.message });
    throw err;
  }
});

vaultGitRouter.get("/diff", (req, res) => {
  const parsed = GitDiffInput.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid query", issues: parsed.error.issues });
  }
  try {
    const result = getGitDiff(config.vaultRoot, parsed.data.path, parsed.data.ref);
    res.json(result);
  } catch (err) {
    if (err instanceof PathTraversalError) return res.status(400).json({ error: err.message });
    if (err instanceof GitCommandError) return res.status(500).json({ error: err.message });
    throw err;
  }
});
