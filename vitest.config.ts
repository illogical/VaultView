import { defineConfig } from "vitest/config";

// On Windows, VS Code terminals often start in a lowercase-drive cwd ("c:\..."),
// while Vitest resolves test files with an uppercase drive ("C:/..."). The two
// spellings load @vitest/runner twice, and every suite then fails with
// "Cannot read properties of undefined (reading 'config')". Normalizing the
// root's drive letter keeps a single module instance.
const root = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase());

export default defineConfig({
  root,
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // Tests drive real git processes against scratch repos; on Windows a
    // 12-way concurrent stage+commit test alone takes ~4 s, too close to the
    // 5 s default under load. Matches `bun test --timeout 30000`.
    testTimeout: 30_000,
  },
});
