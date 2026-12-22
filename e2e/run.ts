/**
 * Runs Playwright from a cwd with an uppercase drive letter. VS Code terminals
 * on Windows often start in "c:\…" while modules resolve as "C:\…", and
 * Playwright then loads @playwright/test twice ("did not expect test.describe()
 * to be called here"). Same cause as the workaround in vitest.config.ts.
 * Extra arguments pass through: `bun run test:e2e -g F7`.
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..").replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const result = spawnSync("bunx", ["playwright", "test", ...process.argv.slice(2)], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
