import { defineConfig, devices } from "@playwright/test";
import { E2E_VITE_PORT } from "./e2e/ports.js";

// Browser tests for the diff viewer (docs/features/2026-12-22-diff-viewer-test-coverage.md).
// Not part of `bun run test`: run `bun run test:e2e` (first time: `bunx playwright install chromium`).
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${E2E_VITE_PORT}`,
    viewport: { width: 1400, height: 900 },
  },
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01 } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1400, height: 900 } } }],
  webServer: {
    command: "bun e2e/serve.ts",
    url: `http://localhost:${E2E_VITE_PORT}/`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: "pipe",
  },
});
