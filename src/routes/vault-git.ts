import { Router, type Response } from "express";
import { config } from "../config/config.service.js";
import { GitCommitInput, GitDiffQuery, GitPathInput, GitStatusInput } from "../schemas/vault.schemas.js";
import {
  commitFile,
  discardFile,
  getGitDiff,
  getGitStatus,
  stageFile,
  unstageFile,
} from "../services/vault-git.service.js";
import { sendKnownError } from "./http-errors.js";

export const vaultGitRouter = Router();

function invalid(res: Response, what: "query" | "body", issues: unknown) {
  return res.status(400).json({ error: `Invalid ${what}`, issues });
}

vaultGitRouter.get("/status", async (req, res) => {
  const parsed = GitStatusInput.safeParse(req.query);
  if (!parsed.success) return invalid(res, "query", parsed.error.issues);
  try {
    res.json(await getGitStatus(config.vaultRoot, parsed.data.path));
  } catch (err) {
    if (!sendKnownError(res, err)) throw err;
  }
});

vaultGitRouter.get("/diff", async (req, res) => {
  const parsed = GitDiffQuery.safeParse(req.query);
  if (!parsed.success) return invalid(res, "query", parsed.error.issues);
  try {
    const { path, ref, mode, context } = parsed.data;
    res.json(await getGitDiff(config.vaultRoot, path, ref, mode, { fullContext: context === "full" }));
  } catch (err) {
    if (!sendKnownError(res, err)) throw err;
  }
});

const singleFileOps = {
  stage: stageFile,
  unstage: unstageFile,
  discard: discardFile,
} as const;

for (const [name, op] of Object.entries(singleFileOps)) {
  vaultGitRouter.post(`/${name}`, async (req, res) => {
    const parsed = GitPathInput.safeParse(req.body);
    if (!parsed.success) return invalid(res, "body", parsed.error.issues);
    try {
      res.json(await op(config.vaultRoot, parsed.data.path));
    } catch (err) {
      if (!sendKnownError(res, err)) throw err;
    }
  });
}

vaultGitRouter.post("/commit", async (req, res) => {
  const parsed = GitCommitInput.safeParse(req.body);
  if (!parsed.success) return invalid(res, "body", parsed.error.issues);
  try {
    res.json(await commitFile(config.vaultRoot, parsed.data.path, parsed.data.message));
  } catch (err) {
    if (!sendKnownError(res, err)) throw err;
  }
});
