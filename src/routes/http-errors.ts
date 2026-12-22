import type { Response } from "express";
import {
  FileNotFoundError,
  InvalidPathError,
  PathTraversalError,
  ReservedFileError,
} from "../services/vault-file.service.js";
import { FileChangedError } from "../services/vault-raw-save.service.js";
import { GitCommandError, GitLockError, GitStateError, InvalidRefError } from "../services/vault-git.service.js";

/**
 * Maps service errors to HTTP responses for the git routes and the raw save
 * (SPECIFICATION.md §4). Returns false for errors it doesn't own, which the
 * caller rethrows to Express's 500 handler.
 */
export function sendKnownError(res: Response, err: unknown): boolean {
  if (err instanceof PathTraversalError || err instanceof InvalidPathError) {
    res.status(400).json({ error: err.message, code: "INVALID_PATH" });
  } else if (err instanceof InvalidRefError) {
    res.status(400).json({ error: err.message, code: "INVALID_REF" });
  } else if (err instanceof ReservedFileError) {
    res.status(403).json({ error: err.message, code: "RESERVED_FILE" });
  } else if (err instanceof FileNotFoundError) {
    res.status(404).json({ error: err.message, code: "NOT_FOUND" });
  } else if (err instanceof FileChangedError) {
    res.status(409).json({ error: err.message, code: "STALE", path: err.path, currentMtimeMs: err.currentMtimeMs });
  } else if (err instanceof GitStateError) {
    res.status(409).json({ error: err.message, code: err.code, path: err.path, state: err.state });
  } else if (err instanceof GitLockError) {
    res.set("Retry-After", "1").status(503).json({ error: err.message, code: "GIT_LOCKED" });
  } else if (err instanceof GitCommandError) {
    res.status(500).json({ error: err.message, code: "GIT_ERROR" });
  } else {
    return false;
  }
  return true;
}
