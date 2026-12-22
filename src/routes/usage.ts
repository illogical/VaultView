import { existsSync, statSync } from "node:fs";
import { Router, type Response } from "express";
import { config } from "../config/config.service.js";
import { UsageEventInput, UsageResetQuery } from "../schemas/usage.schemas.js";
import { FileNotFoundError, resolveVaultPath, toRelative } from "../services/vault-file.service.js";
import { DataDirInVaultError, UsageUnavailableError, getUsageStore } from "../services/usage.service.js";
import { sendKnownError } from "./http-errors.js";

/**
 * The search palette's usage ranking (SPECIFICATION.md §4.5). Only the
 * browser UI calls these; nothing else records usage.
 */
export const usageRouter = Router();

const store = () => getUsageStore(config.dataDir, config.vaultRoot);

function sendUsageError(res: Response, err: unknown): boolean {
  if (err instanceof UsageUnavailableError || err instanceof DataDirInVaultError) {
    res.status(503).json({ error: err.message, code: "USAGE_UNAVAILABLE" });
    return true;
  }
  return sendKnownError(res, err);
}

usageRouter.post("/events", async (req, res) => {
  const parsed = UsageEventInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid body", issues: parsed.error.issues });
  try {
    const abs = resolveVaultPath(config.vaultRoot, parsed.data.path);
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new FileNotFoundError(parsed.data.path);
    const path = toRelative(config.vaultRoot, abs);
    const result = (await store()).record(path, parsed.data.kind, Date.now());
    res.json({ path: result.path, score: result.score, lastAt: result.lastAt });
  } catch (err) {
    if (!sendUsageError(res, err)) throw err;
  }
});

usageRouter.get("/", async (_req, res) => {
  try {
    res.json((await store()).list(Date.now()));
  } catch (err) {
    if (!sendUsageError(res, err)) throw err;
  }
});

usageRouter.delete("/", async (req, res) => {
  const parsed = UsageResetQuery.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Invalid query", issues: parsed.error.issues });
  try {
    res.json({ reset: (await store()).reset(parsed.data.path) });
  } catch (err) {
    if (!sendUsageError(res, err)) throw err;
  }
});
