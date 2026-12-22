import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import dotenv from "dotenv";

/**
 * Central source of truth for env-derived configuration. Every setting is a
 * property with a default value declared here; `load()` overrides only the
 * keys actually present in the environment/.env file, so a missing .env
 * never leaves a property undefined.
 */
export class ConfigService {
  /** Absolute path to the AgentVault vault root. Configurable per environment. */
  vaultRoot = resolve(process.cwd(), "test/fixtures/vault");

  /** Port the Express backend listens on. */
  port = 4000;

  /** Node environment. */
  nodeEnv = "development";

  /** Default `owner` value stamped on files created without one. */
  vaultDefaultOwner = "Matt / Agent";

  /** Name/path of the git binary invoked via child_process.spawn (async). */
  gitBin = "git";

  /**
   * Commit author/committer identity for git commits made through VaultView
   * (VAULT_GIT_AUTHOR_NAME / VAULT_GIT_AUTHOR_EMAIL). Empty means "not set":
   * each field then falls back to the vault's effective git config
   * (user.name / user.email), then to "VaultView" / "vaultview@localhost".
   * The production container has no git identity, so without either the
   * defaults apply. See vault-git.service.ts resolveCommitIdentity().
   */
  gitAuthorName = "";
  gitAuthorEmail = "";

  /**
   * Directory holding the built frontend (`vite build` output). When it
   * exists, the backend serves it as a SPA alongside the API (production).
   * In dev, Vite serves the frontend instead and this directory is absent.
   */
  frontendDist = resolve(process.cwd(), "frontend/dist");

  /**
   * VaultView's own state (the search palette's usage ranking, usage.sqlite),
   * never inside the vault. Docker sets DATA_DIR=/data on a named volume;
   * on the host it defaults to ./data (gitignored).
   */
  dataDir = resolve(process.cwd(), "data");

  private loaded = false;

  /**
   * Loads `.env` (if present) and applies any matching environment
   * variables on top of the declared defaults. Idempotent — later calls
   * are no-ops unless `force` is passed.
   */
  load(options: { envPath?: string; force?: boolean } = {}): this {
    if (this.loaded && !options.force) return this;

    const envPath = options.envPath ?? resolve(process.cwd(), ".env");
    if (existsSync(envPath)) {
      const parsed = dotenv.parse(readFileSync(envPath));
      for (const [key, value] of Object.entries(parsed)) {
        if (process.env[key] === undefined) process.env[key] = value;
      }
    }

    if (process.env["VAULT_ROOT"]) {
      this.vaultRoot = resolve(process.env["VAULT_ROOT"]);
    }
    if (process.env["PORT"]) {
      const parsedPort = Number(process.env["PORT"]);
      if (!Number.isNaN(parsedPort)) this.port = parsedPort;
    }
    if (process.env["NODE_ENV"]) {
      this.nodeEnv = process.env["NODE_ENV"];
    }
    if (process.env["VAULT_DEFAULT_OWNER"]) {
      this.vaultDefaultOwner = process.env["VAULT_DEFAULT_OWNER"];
    }
    if (process.env["GIT_BIN"]) {
      this.gitBin = process.env["GIT_BIN"];
    }
    if (process.env["VAULT_GIT_AUTHOR_NAME"]) {
      this.gitAuthorName = process.env["VAULT_GIT_AUTHOR_NAME"].trim();
    }
    if (process.env["VAULT_GIT_AUTHOR_EMAIL"]) {
      this.gitAuthorEmail = process.env["VAULT_GIT_AUTHOR_EMAIL"].trim();
    }
    if (process.env["FRONTEND_DIST"]) {
      this.frontendDist = resolve(process.env["FRONTEND_DIST"]);
    }
    if (process.env["DATA_DIR"]) {
      this.dataDir = resolve(process.env["DATA_DIR"]);
    }
    const rel = relative(this.vaultRoot, this.dataDir);
    if (rel === "" || (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`))) {
      throw new Error(`DATA_DIR must be outside the vault (VAULT_ROOT): ${this.dataDir}`);
    }

    this.loaded = true;
    return this;
  }
}

export const config = new ConfigService();
