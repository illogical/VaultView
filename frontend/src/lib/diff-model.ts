import { diffWordsWithSpace } from "diff";

/**
 * Turns git's unified diff text into the rows the diff viewer draws.
 *
 * The viewer follows JetBrains' diff: a run of removed lines followed by
 * added lines is one *modified* block, its lines paired up side by side with
 * word-level highlights; a run with only one side is *deleted* or *added*.
 * Within a modified block, lines pair by similarity (see alignBlock), so an
 * inserted line doesn't push its neighbors out of step. Rows are aligned, so
 * a line with no partner on the other side gets filler (null).
 */

export type RowKind = "equal" | "added" | "deleted" | "modified";

/** A piece of a line; `changed` pieces get the stronger word-level highlight. */
export interface Segment {
  text: string;
  changed: boolean;
}

export interface LineSide {
  /** 1-based line number on this side. */
  no: number;
  text: string;
  /** Present on paired lines of a modified block that share some text. */
  segments?: Segment[];
}

export interface DiffRow {
  kind: RowKind;
  /** The old (ref) side; null is filler. */
  left: LineSide | null;
  /** The new (working tree or index) side; null is filler. */
  right: LineSide | null;
  /** Index of the change block this row belongs to; null on equal rows. */
  block: number | null;
}

/** Lines git left out between two hunks (only when the diff wasn't requested with full context). */
export interface GapRow {
  kind: "gap";
  count: number;
}

export interface DiffModel {
  rows: Array<DiffRow | GapRow>;
  /** Number of change blocks, for "N differences" and prev/next navigation. */
  blockCount: number;
  /** git reported a binary file, so there are no lines to show. */
  binary: boolean;
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * Word-level pieces for one paired line. Returns undefined when the two lines
 * share no text other than whitespace: highlighting every word would only
 * repeat what the block color already says.
 */
export function wordSegments(oldText: string, newText: string): { left: Segment[]; right: Segment[] } | undefined {
  return segmentsFrom(diffWordsWithSpace(oldText, newText));
}

type WordParts = ReturnType<typeof diffWordsWithSpace>;

function segmentsFrom(parts: WordParts): { left: Segment[]; right: Segment[] } | undefined {
  const sharesText = parts.some((p) => !p.added && !p.removed && p.value.trim() !== "");
  if (!sharesText) return undefined;
  const left: Segment[] = [];
  const right: Segment[] = [];
  for (const part of parts) {
    if (!part.added) left.push({ text: part.value, changed: !!part.removed });
    if (!part.removed) right.push({ text: part.value, changed: !!part.added });
  }
  return { left, right };
}

/** Lines of a modified block pair up only when they are at least this similar. */
export const SIMILARITY_THRESHOLD = 0.5;
/** Above this many old×new line pairs, a block pairs by position instead (the alignment is quadratic). */
export const MAX_ALIGN_CELLS = 2500;

const nonSpaceLength = (s: string) => s.replace(/\s+/g, "").length;

/**
 * How alike two lines are, 0..1: twice the non-whitespace characters they
 * share (by word diff) over the non-whitespace characters of both.
 */
function similarityOf(oldText: string, newText: string, parts: WordParts): number {
  if (oldText === newText) return 1;
  const total = nonSpaceLength(oldText) + nonSpaceLength(newText);
  if (total === 0) return 0;
  let shared = 0;
  for (const p of parts) if (!p.added && !p.removed) shared += nonSpaceLength(p.value);
  return (2 * shared) / total;
}

export function lineSimilarity(oldText: string, newText: string): number {
  return similarityOf(oldText, newText, diffWordsWithSpace(oldText, newText));
}

/** A line of each side, either of which may be filler, plus the word diff of a real pair. */
interface Pair {
  left: LineSide | null;
  right: LineSide | null;
  parts?: WordParts;
}

/** Pairs leftover lines by position; the longer side's surplus gets filler. */
function pairByPosition(removed: LineSide[], added: LineSide[], out: Pair[]): void {
  const n = Math.max(removed.length, added.length);
  for (let i = 0; i < n; i++) out.push({ left: removed[i] ?? null, right: added[i] ?? null });
}

/**
 * Pairs the lines of a modified block by similarity (JetBrains-style): a
 * weighted LCS picks the ordered, non-crossing set of similar pairs with the
 * highest total score; lines between those anchors pair by position.
 */
function alignBlock(removed: LineSide[], added: LineSide[]): Pair[] {
  const n = removed.length;
  const m = added.length;
  const out: Pair[] = [];
  if (n * m > MAX_ALIGN_CELLS) {
    pairByPosition(removed, added, out);
    return out;
  }
  const parts: WordParts[][] = [];
  const score: number[][] = [];
  for (let i = 0; i < n; i++) {
    parts.push([]);
    score.push([]);
    for (let j = 0; j < m; j++) {
      const a = (removed[i] as LineSide).text;
      const b = (added[j] as LineSide).text;
      const p = diffWordsWithSpace(a, b);
      parts[i]!.push(p);
      const s = similarityOf(a, b, p);
      score[i]!.push(s >= SIMILARITY_THRESHOLD ? s : 0);
    }
  }
  // dp[i][j]: best total over removed[i..] × added[j..] (suffixes, so the backtrack runs forwards).
  const dp: Float64Array[] = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const s = score[i]![j]!;
      const diag = s > 0 ? s + dp[i + 1]![j + 1]! : 0;
      dp[i]![j] = Math.max(diag, dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  let i = 0;
  let j = 0;
  let gapOld = 0;
  let gapNew = 0;
  const flushGap = () => {
    pairByPosition(removed.slice(gapOld, i), added.slice(gapNew, j), out);
  };
  while (i < n && j < m) {
    const s = score[i]![j]!;
    if (s > 0 && dp[i]![j] === s + dp[i + 1]![j + 1]!) {
      flushGap();
      out.push({ left: removed[i]!, right: added[j]!, parts: parts[i]![j]! });
      i++;
      j++;
      gapOld = i;
      gapNew = j;
    } else if (dp[i]![j] === dp[i + 1]![j]!) {
      i++;
    } else {
      j++;
    }
  }
  i = n;
  j = m;
  flushGap();
  return out;
}

export function parseUnifiedDiff(diff: string): DiffModel {
  const rows: Array<DiffRow | GapRow> = [];
  let blockCount = 0;
  let binary = false;

  let inHunk = false;
  let oldNo = 0;
  let newNo = 0;
  /** Line numbers each side has reached, to size the gap before the next hunk. */
  let lastOld = 0;
  let removed: LineSide[] = [];
  let added: LineSide[] = [];

  const flush = () => {
    if (removed.length === 0 && added.length === 0) return;
    const block = blockCount++;
    if (removed.length > 0 && added.length > 0) {
      for (const { left, right, parts } of alignBlock(removed, added)) {
        if (left && right) {
          const segs = parts ? segmentsFrom(parts) : wordSegments(left.text, right.text);
          if (segs) {
            left.segments = segs.left;
            right.segments = segs.right;
          }
        }
        rows.push({ kind: "modified", left, right, block });
      }
    } else if (removed.length > 0) {
      for (const left of removed) rows.push({ kind: "deleted", left, right: null, block });
    } else {
      for (const right of added) rows.push({ kind: "added", left: null, right, block });
    }
    removed = [];
    added = [];
  };

  const lines = diff.split("\n");
  // A diff ends with a newline, which leaves one empty string that isn't a line.
  if (lines.at(-1) === "") lines.pop();

  for (const line of lines) {
    // A file header ends any hunk, and the next file numbers its lines from 1.
    // (Inside a hunk every line starts with " ", "-", "+" or "\", so this can't be content.)
    if (line.startsWith("diff --git ")) {
      flush();
      inHunk = false;
      lastOld = 0;
      continue;
    }
    const hunk = HUNK.exec(line);
    if (hunk) {
      flush();
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[3]);
      // An empty side is reported as "-0,0": its first line would be 1.
      if (hunk[2] === "0") oldNo += 1;
      if (hunk[4] === "0") newNo += 1;
      const skipped = oldNo - 1 - lastOld;
      if (skipped > 0 && hunk[2] !== "0") rows.push({ kind: "gap", count: skipped });
      inHunk = true;
      continue;
    }
    if (!inHunk) {
      if (line.startsWith("Binary files ")) binary = true;
      continue;
    }
    const tag = line[0];
    const text = line.slice(1);
    if (tag === "-") {
      removed.push({ no: oldNo++, text });
    } else if (tag === "+") {
      added.push({ no: newNo++, text });
    } else if (tag === " " || line === "") {
      // git writes an empty context line as a single space; tolerate a bare "" too.
      flush();
      rows.push({ kind: "equal", left: { no: oldNo++, text }, right: { no: newNo++, text }, block: null });
    } else if (tag === "\\") {
      // "\ No newline at end of file": a note on the line before, not a line.
      continue;
    } else {
      // The next file's header ("diff --git …") ends this hunk.
      flush();
      inHunk = false;
    }
    lastOld = oldNo - 1;
  }
  flush();

  return { rows, blockCount, binary };
}

/** One line of the unified (single-column) view. */
export interface UnifiedLine {
  kind: "equal" | "removed" | "added";
  oldNo: number | null;
  newNo: number | null;
  text: string;
  segments?: Segment[];
  block: number | null;
}

/** The same model as a single column: each block's old lines, then its new lines. */
export function toUnified(model: DiffModel): Array<UnifiedLine | GapRow> {
  const out: Array<UnifiedLine | GapRow> = [];
  let pendingOld: UnifiedLine[] = [];
  let pendingNew: UnifiedLine[] = [];
  const flush = () => {
    out.push(...pendingOld, ...pendingNew);
    pendingOld = [];
    pendingNew = [];
  };
  for (const row of model.rows) {
    if (row.kind === "gap") {
      flush();
      out.push(row);
    } else if (row.kind === "equal") {
      flush();
      out.push({ kind: "equal", oldNo: row.left?.no ?? null, newNo: row.right?.no ?? null, text: row.left?.text ?? "", block: null });
    } else {
      if (row.left) {
        pendingOld.push({ kind: "removed", oldNo: row.left.no, newNo: null, text: row.left.text, block: row.block, ...seg(row.left) });
      }
      if (row.right) {
        pendingNew.push({ kind: "added", oldNo: null, newNo: row.right.no, text: row.right.text, block: row.block, ...seg(row.right) });
      }
    }
  }
  flush();
  return out;
}

// exactOptionalPropertyTypes: only spread `segments` when there are some.
function seg(side: LineSide): { segments?: Segment[] } {
  return side.segments ? { segments: side.segments } : {};
}

/** A run of hidden unchanged lines, keyed by the index of its first hidden item. */
export interface Fold {
  kind: "fold";
  start: number;
  count: number;
}

export type Folded<T> = { kind: "item"; item: T; index: number } | Fold;

/**
 * Hides long runs of unchanged lines, keeping `context` lines next to each
 * change (JetBrains' "collapse unchanged fragments"). Runs shorter than
 * `minRun` stay visible; folds whose start is in `expanded` stay open.
 */
export function foldUnchanged<T>(
  items: readonly T[],
  isUnchanged: (item: T) => boolean,
  options: { context?: number; minRun?: number; expanded?: ReadonlySet<number> } = {},
): Array<Folded<T>> {
  const context = options.context ?? 3;
  const minRun = options.minRun ?? 8;
  const out: Array<Folded<T>> = [];
  let i = 0;
  while (i < items.length) {
    if (!isUnchanged(items[i] as T)) {
      out.push({ kind: "item", item: items[i] as T, index: i });
      i++;
      continue;
    }
    let end = i;
    while (end < items.length && isUnchanged(items[end] as T)) end++;
    // Keep context after a change before the run, and before the change after it.
    const keepHead = i === 0 ? 0 : context;
    const keepTail = end === items.length ? 0 : context;
    const hidden = end - i - keepHead - keepTail;
    const foldStart = i + keepHead;
    if (end - i >= minRun && hidden > 0 && !options.expanded?.has(foldStart)) {
      for (let k = i; k < foldStart; k++) out.push({ kind: "item", item: items[k] as T, index: k });
      out.push({ kind: "fold", start: foldStart, count: hidden });
      for (let k = foldStart + hidden; k < end; k++) out.push({ kind: "item", item: items[k] as T, index: k });
    } else {
      for (let k = i; k < end; k++) out.push({ kind: "item", item: items[k] as T, index: k });
    }
    i = end;
  }
  return out;
}
