import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const TEMPLATE_DIR = resolve(import.meta.dirname, "..", "fixtures", "vault-template");

function git(cwd: string, args: string[]): void {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  }
}

/**
 * Copies the static fixture vault template into a fresh temp directory and
 * initializes it as a git repo with one baseline commit, so status/diff
 * tests have a real HEAD to compare against. Never touches the real
 * AgentVault vault.
 */
export function createTestVault(): string {
  const dir = mkdtempSync(join(tmpdir(), "vaultview-test-vault-"));
  cpSync(TEMPLATE_DIR, dir, { recursive: true });

  git(dir, ["init", "-q"]);
  git(dir, ["config", "user.email", "test@vaultview.local"]);
  git(dir, ["config", "user.name", "VaultView Test"]);
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-q", "-m", "baseline"]);

  return dir;
}

export function destroyTestVault(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}
