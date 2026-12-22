import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildDiffFixtures, DIFF_CASES, indexJson } from "./setup/diff-fixtures.js";

// The committed golden diffs (read by frontend/src/__tests__/diff-model.corpus.test.ts
// and diff-view.test.tsx) must be exactly what git and getGitDiff produce today.
// If this fails after a deliberate change, run `bun run fixtures:diff` and review the diff.

const DIR = resolve(import.meta.dirname, "fixtures", "diffs");

describe("golden diff fixtures", () => {
  it("cases.json lists every case", () => {
    expect(readFileSync(join(DIR, "cases.json"), "utf8")).toBe(indexJson());
  });

  it("has no stale case folders", () => {
    const folders = readdirSync(DIR, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    expect(folders).toEqual(DIFF_CASES.map((c) => c.name).sort());
  });

  it("matches what git produces now", async () => {
    const built = await buildDiffFixtures();
    for (const [name, files] of built) {
      const caseDir = join(DIR, name);
      expect(readdirSync(caseDir).sort(), name).toEqual(Object.keys(files).sort());
      for (const [file, text] of Object.entries(files)) {
        const path = join(caseDir, file);
        expect(existsSync(path), `${name}/${file}`).toBe(true);
        expect(readFileSync(path, "utf8"), `${name}/${file}`).toBe(text);
      }
    }
  });
});
