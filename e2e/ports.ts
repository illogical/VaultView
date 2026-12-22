/** Shared by playwright.config.ts, e2e/serve.ts and the specs. */
export const E2E_VITE_PORT = 17190;
export const E2E_BACKEND_PORT = 4190;

/** Corpus cases (test/setup/diff-fixtures.ts) that the e2e vault holds as real changes. */
export const E2E_CASES = ["scattered-edits", "delete-and-edit", "long-line", "insert-above-edit", "code-ts-refactor"] as const;

/** Where a case's file lives in the e2e vault. */
export const e2ePath = (c: { name: string; file: string }) => `e2e/${c.name}${c.file.slice(c.file.lastIndexOf("."))}`;
