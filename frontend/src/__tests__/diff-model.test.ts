import { describe, expect, it } from "vitest";
import {
  type DiffRow,
  foldUnchanged,
  lineSimilarity,
  MAX_ALIGN_CELLS,
  parseUnifiedDiff,
  toUnified,
  wordSegments,
} from "../lib/diff-model.js";

const HEADER = "diff --git a/n.md b/n.md\nindex 1111111..2222222 100644\n--- a/n.md\n+++ b/n.md\n";

function rowsOf(diff: string): DiffRow[] {
  return parseUnifiedDiff(diff).rows.filter((r): r is DiffRow => r.kind !== "gap");
}

describe("parseUnifiedDiff", () => {
  it("returns nothing for an empty diff", () => {
    expect(parseUnifiedDiff("")).toEqual({ rows: [], blockCount: 0, binary: false });
  });

  it("aligns equal lines and numbers both sides", () => {
    const rows = rowsOf(`${HEADER}@@ -1,3 +1,4 @@\n a\n b\n+new\n c\n`);
    expect(rows.map((r) => r.kind)).toEqual(["equal", "equal", "added", "equal"]);
    expect(rows[2]).toEqual({ kind: "added", left: null, right: { no: 3, text: "new" }, block: 0 });
    expect(rows[3]?.left?.no).toBe(3);
    expect(rows[3]?.right?.no).toBe(4);
  });

  it("marks a removal-only run as deleted", () => {
    const model = parseUnifiedDiff(`${HEADER}@@ -1,3 +1,1 @@\n keep\n-gone 1\n-gone 2\n`);
    const rows = model.rows as DiffRow[];
    expect(rows.slice(1).map((r) => [r.kind, r.left?.text, r.right])).toEqual([
      ["deleted", "gone 1", null],
      ["deleted", "gone 2", null],
    ]);
    expect(model.blockCount).toBe(1);
  });

  it("pairs a modified block with unequal lengths and pads the shorter side", () => {
    const rows = rowsOf(`${HEADER}@@ -1,2 +1,3 @@\n-one two\n-three\n+one 2\n+three\n+four\n`);
    expect(rows.map((r) => [r.kind, r.left?.text ?? null, r.right?.text ?? null])).toEqual([
      ["modified", "one two", "one 2"],
      ["modified", "three", "three"],
      ["modified", null, "four"],
    ]);
    expect(rows.every((r) => r.block === 0)).toBe(true);
  });

  it("adds word-level segments to paired lines that share text", () => {
    const [row] = rowsOf(`${HEADER}@@ -1 +1 @@\n-the quick fox\n+the slow fox\n`);
    expect(row?.left?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(["quick"]);
    expect(row?.right?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(["slow"]);
    expect(row?.right?.segments?.map((s) => s.text).join("")).toBe("the slow fox");
  });

  it("counts separate blocks and inserts a gap between hunks", () => {
    const model = parseUnifiedDiff(`${HEADER}@@ -1,2 +1,2 @@\n-a\n+A\n b\n@@ -10,2 +10,2 @@\n c\n-d\n+D\n`);
    expect(model.blockCount).toBe(2);
    expect(model.rows.map((r) => r.kind)).toEqual(["modified", "equal", "gap", "equal", "modified"]);
    expect(model.rows[2]).toEqual({ kind: "gap", count: 7 });
  });

  it("puts a gap before a first hunk that starts past line 1", () => {
    const model = parseUnifiedDiff(`${HEADER}@@ -5,1 +5,1 @@\n-x\n+y\n`);
    expect(model.rows[0]).toEqual({ kind: "gap", count: 4 });
  });

  it("ignores the no-newline marker", () => {
    const rows = rowsOf(`${HEADER}@@ -1 +1 @@\n-last\n\\ No newline at end of file\n+last\n`);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("modified");
  });

  it("numbers a new file from line 1", () => {
    const rows = rowsOf("diff --git a/n.md b/n.md\nnew file mode 100644\n--- /dev/null\n+++ b/n.md\n@@ -0,0 +1,2 @@\n+a\n+b\n");
    expect(rows.map((r) => r.right?.no)).toEqual([1, 2]);
    expect(rows.every((r) => r.kind === "added")).toBe(true);
  });

  it("flags binary files", () => {
    expect(parseUnifiedDiff(`diff --git a/i.png b/i.png\nBinary files a/i.png and b/i.png differ\n`).binary).toBe(true);
  });

  it("reads a hunk header that carries section text after the second @@", () => {
    const rows = rowsOf(`${HEADER}@@ -3,2 +3,2 @@ ## Heading\n keep\n-old\n+new\n`);
    expect(rows.map((r) => [r.kind, r.left?.no ?? null, r.right?.no ?? null])).toEqual([
      ["equal", 3, 3],
      ["modified", 4, 4],
    ]);
  });

  it("a mode-only change or a pure rename has no rows (the viewer says No differences)", () => {
    const mode = parseUnifiedDiff("diff --git a/n.md b/n.md\nold mode 100644\nnew mode 100755\n");
    const rename = parseUnifiedDiff("diff --git a/a.md b/b.md\nsimilarity index 100%\nrename from a.md\nrename to b.md\n");
    for (const m of [mode, rename]) expect(m).toEqual({ rows: [], blockCount: 0, binary: false });
  });

  it("restarts gap sizing for each file of a multi-file diff", () => {
    const second = "diff --git a/m.md b/m.md\nindex 3333333..4444444 100644\n--- a/m.md\n+++ b/m.md\n";
    const model = parseUnifiedDiff(`${HEADER}@@ -20,2 +20,2 @@\n a\n-b\n+B\n${second}@@ -5,1 +5,1 @@\n-c\n+C\n`);
    expect(model.blockCount).toBe(2);
    // m.md's first hunk starts at line 5: 4 lines before it, whatever n.md reached.
    expect(model.rows.filter((r) => r.kind === "gap")).toEqual([
      { kind: "gap", count: 19 },
      { kind: "gap", count: 4 },
    ]);
  });
});

/** A modified block: the removed lines, then the added lines. */
function block(removed: string[], added: string[]): string {
  const body = [...removed.map((l) => `-${l}`), ...added.map((l) => `+${l}`)].join("\n");
  return `${HEADER}@@ -1,${removed.length} +1,${added.length} @@\n${body}\n`;
}
const pairs = (rows: DiffRow[]) => rows.map((r) => [r.left?.text ?? null, r.right?.text ?? null]);

describe("pairing lines of a modified block by similarity", () => {
  it("scores lines by shared words", () => {
    expect(lineSimilarity("same", "same")).toBe(1);
    expect(lineSimilarity("First paragraph.", "First paragraph, revised.")).toBeGreaterThan(0.7);
    expect(lineSimilarity("First paragraph.", "An inserted sentence.")).toBeLessThan(0.2);
    expect(lineSimilarity("  ", "\t")).toBe(0);
  });

  it("an inserted line above an edit gets filler, and the edit pairs with its original", () => {
    const rows = rowsOf(block(["the quick fox"], ["a new first line", "the slow fox"]));
    expect(pairs(rows)).toEqual([
      [null, "a new first line"],
      ["the quick fox", "the slow fox"],
    ]);
    expect(rows[1]?.right?.segments?.filter((s) => s.changed).map((s) => s.text)).toEqual(["slow"]);
    expect(rows[0]?.right?.segments).toBeUndefined();
  });

  it("a dropped line above an edit gets filler on the right", () => {
    expect(pairs(rowsOf(block(["drop me", "keep this text", "end"], ["keep that text"])))).toEqual([
      ["drop me", null],
      ["keep this text", "keep that text"],
      ["end", null],
    ]);
  });

  it("an unrelated one-for-one rewrite stays on one row", () => {
    expect(pairs(rowsOf(block(["alpha"], ["omega"])))).toEqual([["alpha", "omega"]]);
  });

  it("lines between matches pair by position", () => {
    expect(pairs(rowsOf(block(["head one", "x", "y", "tail two"], ["head 1", "p", "tail 2"])))).toEqual([
      ["head one", "head 1"],
      ["x", "p"],
      ["y", null],
      ["tail two", "tail 2"],
    ]);
  });

  it("keeps both sides in order: crossing matches are not taken", () => {
    // Each new line matches the other old line, so only one of the two pairs can stand.
    const rows = rowsOf(block(["alpha beta gamma", "delta epsilon zeta"], ["delta epsilon eta", "alpha beta theta"]));
    expect(rows.flatMap((r) => (r.left ? [r.left.no] : []))).toEqual([1, 2]);
    expect(rows.flatMap((r) => (r.right ? [r.right.no] : []))).toEqual([1, 2]);
    expect(rows).toHaveLength(3);
  });

  it("a block above the size cap pairs by position", () => {
    const n = Math.ceil(Math.sqrt(MAX_ALIGN_CELLS)) + 1;
    const removed = Array.from({ length: n }, (_, i) => `old line ${i}`);
    const added = ["inserted", ...removed.map((l) => `${l} changed`)];
    expect(pairs(rowsOf(block(removed, added)))[0]).toEqual(["old line 0", "inserted"]);
  });

  it("aligns a 50×50 block quickly", () => {
    const removed = Array.from({ length: 50 }, (_, i) => `const value${i} = compute(${i}, "some text");`);
    const added = ["// a new comment", ...removed.slice(0, 49).map((l) => l.replace("some", "other"))];
    const start = performance.now();
    const rows = rowsOf(block(removed, added));
    expect(performance.now() - start).toBeLessThan(500);
    expect(pairs(rows)[0]).toEqual([null, "// a new comment"]);
    expect(pairs(rows)[1]).toEqual([removed[0], added[1]]);
  });
});

describe("wordSegments", () => {
  it("skips lines with nothing in common", () => {
    expect(wordSegments("alpha", "omega")).toBeUndefined();
  });
});

describe("toUnified", () => {
  it("lists each block's old lines before its new lines", () => {
    const model = parseUnifiedDiff(`${HEADER}@@ -1,3 +1,3 @@\n keep\n-a\n-b\n+A\n+B\n`);
    expect(toUnified(model).map((l) => (l.kind === "gap" ? "gap" : `${l.kind}:${l.text}`))).toEqual([
      "equal:keep",
      "removed:a",
      "removed:b",
      "added:A",
      "added:B",
    ]);
  });
});

describe("foldUnchanged", () => {
  const items = [..."cuuuuuuuuuuuuc"]; // change, 12 unchanged, change
  const unchanged = (c: string) => c === "u";

  it("folds the middle of a long run, keeping context on both sides", () => {
    const out = foldUnchanged(items, unchanged, { context: 3, minRun: 8 });
    expect(out.filter((f) => f.kind === "fold")).toEqual([{ kind: "fold", start: 4, count: 6 }]);
    expect(out.filter((f) => f.kind === "item")).toHaveLength(8);
  });

  it("keeps no leading context at the top of the file", () => {
    const out = foldUnchanged([..."uuuuuuuuuuc"], unchanged, { context: 3, minRun: 8 });
    expect(out[0]).toEqual({ kind: "fold", start: 0, count: 7 });
  });

  it("leaves short runs and expanded folds open", () => {
    expect(foldUnchanged([..."cuuuc"], unchanged).every((f) => f.kind === "item")).toBe(true);
    const open = foldUnchanged(items, unchanged, { expanded: new Set([4]) });
    expect(open.every((f) => f.kind === "item")).toBe(true);
  });
});
