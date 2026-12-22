import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const TEMPLATE_DIR = resolve(import.meta.dirname, "..", "fixtures", "vault-template");

export const TEST_GIT_NAME = "VaultView Test";
export const TEST_GIT_EMAIL = "test@vaultview.local";

/** Runs git synchronously in a test vault (test code only — src/ must stay async). */
export function gitOut(cwd: string, args: string[]): string {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  }
  return result.stdout;
}

export interface TestVaultOptions {
  /**
   * Local core.autocrlf for the scratch repo. Defaults to false so the
   * host's global setting (often true on Windows) can't change results.
   */
  autocrlf?: boolean;
  /** Convert every fixture file to CRLF before the baseline commit (a Windows checkout). */
  crlf?: boolean;
  /** Write user.name/user.email into the repo config (default true). */
  identity?: boolean;
}

function convertTreeToCrlf(dir: string): void {
  for (const entry of readdirSync(dir)) {
    const abs = join(dir, entry);
    if (statSync(abs).isDirectory()) {
      convertTreeToCrlf(abs);
    } else if (entry.endsWith(".md")) {
      const lf = readFileSync(abs, "utf8").replace(/\r\n/g, "\n");
      writeFileSync(abs, lf.replace(/\n/g, "\r\n"), "utf8");
    }
  }
}

/**
 * Copies the static fixture vault template into a fresh temp directory and
 * initializes it as a git repo with one baseline commit, so status/diff
 * tests have a real HEAD to compare against. Never touches the real
 * AgentVault vault.
 */
export function createTestVault(options: TestVaultOptions = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "vaultview-test-vault-"));
  cpSync(TEMPLATE_DIR, dir, { recursive: true });
  if (options.crlf) convertTreeToCrlf(dir);

  gitOut(dir, ["init", "-q"]);
  gitOut(dir, ["config", "core.autocrlf", options.autocrlf ? "true" : "false"]);
  gitOut(dir, ["config", "commit.gpgsign", "false"]);
  if (options.identity ?? true) {
    gitOut(dir, ["config", "user.email", TEST_GIT_EMAIL]);
    gitOut(dir, ["config", "user.name", TEST_GIT_NAME]);
  }
  gitOut(dir, ["add", "-A"]);
  gitOut(dir, ["-c", `user.name=${TEST_GIT_NAME}`, "-c", `user.email=${TEST_GIT_EMAIL}`, "commit", "-q", "-m", "baseline"]);

  return dir;
}

export function destroyTestVault(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

/**
 * Points git at an empty global config and disables the system config for
 * every git process this test process spawns, so a developer's own
 * ~/.gitconfig identity can't leak into "no identity configured" tests.
 * Returns a function that restores the previous environment.
 */
export function isolateGlobalGitConfig(): () => void {
  const dir = mkdtempSync(join(tmpdir(), "vaultview-gitcfg-"));
  const file = join(dir, "gitconfig");
  writeFileSync(file, "", "utf8");
  const previous = {
    GIT_CONFIG_GLOBAL: process.env["GIT_CONFIG_GLOBAL"],
    GIT_CONFIG_NOSYSTEM: process.env["GIT_CONFIG_NOSYSTEM"],
  };
  process.env["GIT_CONFIG_GLOBAL"] = file;
  process.env["GIT_CONFIG_NOSYSTEM"] = "1";
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  };
}
