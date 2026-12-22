import { diffWordsWithSpace } from "diff";

/**
 * Turns git's unified diff text into the rows the diff viewer draws.
 *
 * The viewer follows JetBrains' diff: a run of removed lines followed by
 * added lines is one *modified* block, its lines paired up side by side with
 * word-level highlights; a run with only one side is *deleted* or *added*.
 * Rows are aligned, so a side with fewer lines in a block gets filler (null).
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
  const parts = diffWordsWithSpace(oldText, newText);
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
      const n = Math.max(removed.length, added.length);
      for (let i = 0; i < n; i++) {
        const left = removed[i] ?? null;
        const right = added[i] ?? null;
        if (left && right) {
          const segs = wordSegments(left.text, right.text);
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
