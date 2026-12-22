/**
 * Regenerates the diff viewer's golden corpus in test/fixtures/diffs/ from the
 * cases in test/setup/diff-fixtures.ts, using the real getGitDiff in scratch
 * repos. Run after adding or changing a case: `bun run fixtures:diff`.
 * test/diff-fixtures.test.ts fails if the committed files fall out of date.
 */
import { resolve } from "node:path";
import { DIFF_CASES, writeDiffFixtures } from "../test/setup/diff-fixtures.js";

const dir = resolve(import.meta.dirname, "..", "test", "fixtures", "diffs");
await writeDiffFixtures(dir);
console.log(`Wrote ${DIFF_CASES.length} diff fixture cases to ${dir}`);
