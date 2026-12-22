/**
 * Playwright's web server (playwright.config.ts): a scratch vault holding a
 * few diff corpus cases with real working-tree changes, the backend pointed at
 * it, and Vite in front. Never touches the real vault. Ports are separate from
 * the Docker instance's (17114) so both can run at once.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createTestVault, destroyTestVault, gitOut } from "../test/setup/create-test-vault.js";
import { DIFF_CASES } from "../test/setup/diff-fixtures.js";
import { E2E_BACKEND_PORT, E2E_CASES, E2E_VITE_PORT, e2ePath } from "./ports.js";

const root = resolve(import.meta.dirname, "..");
const vault = createTestVault();
// The usage store (search palette ranking) gets its own scratch folder, outside the vault.
const dataDir = mkdtempSync(join(tmpdir(), "vaultview-e2e-data-"));

const write = (rel: string, text: string) => {
  const abs = join(vault, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, text, "utf8");
};

// Commit each case's old version, then leave its new version in the working tree.
const cases = DIFF_CASES.filter((c) => (E2E_CASES as readonly string[]).includes(c.name));
for (const c of cases) if (c.old !== undefined) write(e2ePath(c), c.old);
// A file with both a staged and an unstaged change, for the mode tabs.
write("e2e/staged.md", "base line\n");
gitOut(vault, ["add", "-A"]);
gitOut(vault, ["commit", "-q", "-m", "e2e baseline"]);
for (const c of cases) if (c.new !== undefined) write(e2ePath(c), c.new);
write("e2e/staged.md", "staged text\n");
gitOut(vault, ["add", "e2e/staged.md"]);
write("e2e/staged.md", "working text\n");

const env = { ...process.env, VAULT_ROOT: vault, DATA_DIR: dataDir, PORT: String(E2E_BACKEND_PORT), VITE_PORT: String(E2E_VITE_PORT) };
const children: ChildProcess[] = [
  spawn("bun", ["src/dev.ts"], { cwd: root, env, stdio: "inherit" }),
  spawn("bun", ["run", "dev"], { cwd: join(root, "frontend"), env, stdio: "inherit" }),
];
console.log(`e2e vault: ${vault}`);

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  destroyTestVault(vault);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // Windows may still hold the SQLite file for a moment; it's in the temp folder.
  }
  process.exit(code);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
for (const child of children) child.on("exit", (code) => stop(code ?? 1));
