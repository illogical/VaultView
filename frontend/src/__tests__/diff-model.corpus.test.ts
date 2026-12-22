import { describe, expect, it } from "vitest";
import { type DiffModel, type DiffRow, foldUnchanged, parseUnifiedDiff, toUnified } from "../lib/diff-model.js";
import { corpusCase, fileLines, loadDiffCorpus } from "./support/diff-corpus.js";

// Invariants of the diff model over real git output (test/fixtures/diffs,
// docs/features/2026-12-22-diff-viewer-test-coverage.md). Whatever the edit,
// the viewer's two columns must be the two files, line for line.

const corpus = loadDiffCorpus();
const lineRows = (m: DiffModel) => m.rows.filter((r): r is DiffRow => r.kind !== "gap");

describe.each(corpus.map((c) => [c.name, c] as const))("corpus case %s", (_name, c) => {
  const oldLines = fileLines(c.oldText);
  const newLines = fileLines(c.newText);
  const full = parseUnifiedDiff(c.full);
  const partial = parseUnifiedDiff(c.partial);

  it("full context: the left column is the old file and the right column the new file", () => {
    const rows = lineRows(full);
    expect(full.rows.some((r) => r.kind === "gap")).toBe(false);
    expect(rows.flatMap((r) => (r.left ? [r.left.text] : []))).toEqual(oldLines);
    expect(rows.flatMap((r) => (r.right ? [r.right.text] : []))).toEqual(newLines);
  });

  it("full context: line numbers run 1..n on both sides", () => {
    const rows = lineRows(full);
    expect(rows.flatMap((r) => (r.left ? [r.left.no] : []))).toEqual(oldLines.map((_, i) => i + 1));
    expect(rows.flatMap((r) => (r.right ? [r.right.no] : []))).toEqual(newLines.map((_, i) => i + 1));
  });

  it("row kinds agree with their sides", () => {
    for (const r of lineRows(full)) {
      if (r.kind === "equal") {
        expect(r.left?.text).toBe(r.right?.text);
        expect(r.block).toBeNull();
      } else {
        expect(r.block).not.toBeNull();
        if (r.kind === "added") expect(r.left).toBeNull();
        if (r.kind === "deleted") expect(r.right).toBeNull();
        if (r.kind === "modified") expect(r.left !== null || r.right !== null).toBe(true);
      }
    }
  });

  it("blocks are numbered 0..n-1 in order, each one contiguous", () => {
    for (const m of [full, partial]) {
      const ids = lineRows(m).flatMap((r) => (r.block === null ? [] : [r.block]));
      const distinct = [...new Set(ids)];
      expect(distinct).toEqual(distinct.map((_, i) => i));
      expect(m.blockCount).toBe(distinct.length);
      // Contiguous: once a block ends it never comes back.
      const runs = ids.filter((id, i) => i === 0 || ids[i - 1] !== id);
      expect(runs).toEqual(distinct);
    }
    expect(partial.blockCount).toBe(full.blockCount);
  });

  it("word segments join back to their line", () => {
    for (const r of lineRows(full)) {
      for (const side of [r.left, r.right]) {
        if (side?.segments) expect(side.segments.map((s) => s.text).join("")).toBe(side.text);
      }
    }
  });

  it("the unified view rebuilds both files", () => {
    const lines = toUnified(full).filter((l) => l.kind !== "gap");
    expect(lines.filter((l) => l.kind !== "added").map((l) => l.text)).toEqual(oldLines);
    expect(lines.filter((l) => l.kind !== "removed").map((l) => l.text)).toEqual(newLines);
    expect(lines.filter((l) => l.kind !== "added").map((l) => l.oldNo)).toEqual(oldLines.map((_, i) => i + 1));
    expect(lines.filter((l) => l.kind !== "removed").map((l) => l.newNo)).toEqual(newLines.map((_, i) => i + 1));
  });

  it("default context: shown lines match the files and gaps match the skipped lines", () => {
    let lastOld = 0;
    for (const r of partial.rows) {
      if (r.kind === "gap") {
        const next = partial.rows[partial.rows.indexOf(r) + 1];
        const nextOld = next && next.kind !== "gap" ? (next.left?.no ?? null) : null;
        if (nextOld !== null) expect(r.count).toBe(nextOld - 1 - lastOld);
        continue;
      }
      if (r.left) {
        expect(r.left.text).toBe(oldLines[r.left.no - 1]);
        lastOld = r.left.no;
      }
      if (r.right) expect(r.right.text).toBe(newLines[r.right.no - 1]);
    }
  });

  it("folding covers every row exactly once, in order", () => {
    const options = [
      { context: 3, minRun: 8 },
      { context: 0, minRun: 1 },
      { context: 1, minRun: 3, expanded: new Set([0, 2, 5]) },
    ];
    for (const items of [full.rows, partial.rows]) {
      for (const opt of options) {
        const covered: number[] = [];
        for (const f of foldUnchanged(items, (r) => r.kind === "equal", opt)) {
          if (f.kind === "item") covered.push(f.index);
          else for (let k = f.start; k < f.start + f.count; k++) covered.push(k);
        }
        expect(covered).toEqual(items.map((_, i) => i));
      }
    }
  });
});

describe("corpus case shapes", () => {
  const model = (name: string) => parseUnifiedDiff(corpusCase(name).full);
  const kinds = (name: string) => lineRows(model(name)).map((r) => r.kind);

  it("a staged new file is all added; a deleted file all deleted", () => {
    expect(new Set(kinds("new-file"))).toEqual(new Set(["added"]));
    expect(new Set(kinds("deleted-file"))).toEqual(new Set(["deleted"]));
    expect(new Set(kinds("empty-to-content"))).toEqual(new Set(["added"]));
    expect(new Set(kinds("content-to-empty"))).toEqual(new Set(["deleted"]));
  });

  it("whitespace-only edits highlight only whitespace", () => {
    const rows = lineRows(model("whitespace-only")).filter((r) => r.kind !== "equal");
    expect(rows.map((r) => r.kind)).toEqual(["modified", "modified"]);
    for (const r of rows) {
      const changed = [...(r.left?.segments ?? []), ...(r.right?.segments ?? [])].filter((s) => s.changed);
      expect(changed.length).toBeGreaterThan(0);
      expect(changed.every((s) => s.text.trim() === "")).toBe(true);
    }
  });

  it("content that looks like diff syntax is read as content", () => {
    const m = model("diff-syntax-lookalikes");
    expect(m.blockCount).toBe(2);
    const equalTexts = lineRows(m)
      .filter((r) => r.kind === "equal")
      .map((r) => r.left?.text);
    expect(equalTexts).toEqual(["```diff", "@@ -1 +1 @@", "-old", "\\ No newline at end of file", "```"]);
  });

  it("a word changed in a long line is the only highlight", () => {
    const [row] = lineRows(model("long-line")).filter((r) => r.kind === "modified");
    expect(row?.left?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(["MIDDLE"]);
    expect(row?.right?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(["CENTER"]);
  });

  it("emoji and combining marks survive word highlighting", () => {
    const rows = lineRows(model("unicode-and-tabs"));
    const emoji = rows.find((r) => r.left?.text.startsWith("👩‍💻"));
    expect(emoji?.left?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(["writes"]);
    expect(emoji?.right?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(["reviews"]);
    expect(rows.find((r) => r.left?.text === "é composed")?.kind).toBe("equal");
  });

  it("the no-newline markers don't become lines", () => {
    expect(lineRows(model("newline-added-at-eof")).map((r) => [r.kind, r.left?.text ?? null, r.right?.text ?? null])).toEqual([
      ["equal", "first", "first"],
      ["modified", "last", "last"],
    ]);
  });

  it("scattered edits give separate blocks and gaps in the default diff", () => {
    const c = corpusCase("scattered-edits");
    const partial = parseUnifiedDiff(c.partial);
    expect(partial.blockCount).toBe(4);
    expect(partial.rows.filter((r) => r.kind === "gap").length).toBeGreaterThanOrEqual(2);
  });

  // Lines of a modified block pair by similarity, not by position
  // (docs/features/2026-12-22-similarity-line-pairing.md): an inserted line
  // gets filler on the other side instead of pushing its neighbors out of step.
  const modifiedPairs = (name: string) =>
    lineRows(model(name))
      .filter((r) => r.kind === "modified")
      .map((r) => [r.left?.text ?? null, r.right?.text ?? null]);

  it("insert-above-edit pairs 'First paragraph.' with its revision, not with the inserted line", () => {
    expect(modifiedPairs("insert-above-edit")).toEqual([
      [null, "An inserted sentence."],
      ["First paragraph.", "First paragraph, revised."],
    ]);
    const paired = lineRows(model("insert-above-edit")).find((r) => r.left?.text === "First paragraph.");
    // The revision only adds words, so only the right side has a highlight.
    expect(paired?.left?.segments?.some((s) => s.changed)).toBe(false);
    expect(paired?.right?.segments?.filter((s) => s.changed).map((s) => s.text).join("")).toBe(", revised");
  });

  it("code-ts-refactor pairs loadConfig with readConfig; the new helper gets filler", () => {
    expect(modifiedPairs("code-ts-refactor")).toEqual([
      [null, "function requireName(value: { name?: string }) {"],
      [null, '  if (!value.name) throw new Error("name missing");'],
      [null, "}"],
      [null, ""],
      ["export function loadConfig(path: string) {", "export function readConfig(path: string) {"],
      ['  if (!parsed.name) throw new Error("name missing");', "  requireName(parsed);"],
    ]);
    const renamed = lineRows(model("code-ts-refactor")).find((r) => r.left?.text.includes("loadConfig"));
    expect(renamed?.left?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(["loadConfig"]);
    expect(renamed?.right?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(["readConfig"]);
  });

  it("code-json-edit lines up the keys and gives the dropped and added keys filler", () => {
    expect(modifiedPairs("code-json-edit")).toEqual([
      ['  "port": 4000,', '  "port": 17114,'],
      ['  "debug": true,', null],
      ['  "tags": ["a", "b"]', '  "tags": ["a", "b"],'],
      [null, '  "theme": "cobalt2"'],
    ]);
  });
});

describe("large file", () => {
  it("parses a 20,000-line full-context diff quickly", () => {
    const n = 20_000;
    const body: string[] = [];
    for (let i = 1; i <= n; i++) {
      if (i % 400 === 0) body.push(`-line ${i} of the large file, original wording`, `+line ${i} of the large file, revised wording`);
      else body.push(` line ${i} of the large file`);
    }
    const diff = `diff --git a/big.md b/big.md\nindex 1111111..2222222 100644\n--- a/big.md\n+++ b/big.md\n@@ -1,${n} +1,${n} @@\n${body.join("\n")}\n`;

    const start = performance.now();
    const m = parseUnifiedDiff(diff);
    const unified = toUnified(m);
    foldUnchanged(m.rows, (r) => r.kind === "equal");
    foldUnchanged(unified, (l) => l.kind === "equal");
    const elapsed = performance.now() - start;

    expect(m.blockCount).toBe(n / 400);
    expect(lineRows(m)).toHaveLength(n);
    expect(elapsed).toBeLessThan(2000);
  });
});
