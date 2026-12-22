import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type DiffRow,
  type Folded,
  type GapRow,
  type LineSide,
  type RowKind,
  type Segment,
  type UnifiedLine,
  foldUnchanged,
  parseUnifiedDiff,
  toUnified,
} from "../../lib/diff-model.js";
import { useAppStore } from "../../store/index.js";

interface Props {
  /** Unified diff text from GET /api/vault/git/diff, ideally with context=full. */
  diff: string;
  /** Names of the two sides, e.g. "HEAD" and "Working tree". */
  leftLabel: string;
  rightLabel: string;
}

// Row backgrounds by change kind (JetBrains: inserted green, deleted gray, modified blue).
const ROW_BG: Record<Exclude<RowKind, "equal">, string> = {
  added: "bg-diff-added",
  deleted: "bg-diff-deleted",
  modified: "bg-diff-modified",
};
const WORD_BG: Record<Exclude<RowKind, "equal">, string> = {
  added: "bg-diff-added-word",
  deleted: "bg-diff-deleted-word",
  modified: "bg-diff-modified-word",
};
const MARK_BG: Record<Exclude<RowKind, "equal">, string> = {
  added: "bg-diff-added-mark",
  deleted: "bg-diff-deleted-mark",
  modified: "bg-diff-modified-mark",
};

const NUMBER = "select-none px-2 text-right text-diff-line-number tabular-nums";
const TEXT = "min-w-0 whitespace-pre-wrap break-words px-3";

function LineText({ text, segments, word }: { text: string; segments?: Segment[] | undefined; word: string }) {
  if (!segments) return <>{text || " "}</>;
  return (
    <>
      {segments.map((s, i) =>
        s.changed ? (
          <span key={i} className={`rounded-[2px] ${word}`} data-changed="">
            {s.text}
          </span>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

function FoldBar({ count, onExpand, colSpan }: { count: number; onExpand?: () => void; colSpan: string }) {
  const body = (
    <>
      <span aria-hidden="true">⋯</span> {count} unchanged {count === 1 ? "line" : "lines"}
      {onExpand ? <span className="text-link"> · show</span> : <span> not in this diff</span>}
    </>
  );
  return onExpand ? (
    <button
      type="button"
      onClick={onExpand}
      data-fold={count}
      className={`${colSpan} border-y border-line/60 bg-gray-850/50 py-0.5 text-center font-sans text-xs text-gray-500 hover:bg-gray-850 hover:text-gray-300`}
    >
      {body}
    </button>
  ) : (
    <div data-gap={count} className={`${colSpan} border-y border-line/60 bg-gray-850/50 py-0.5 text-center font-sans text-xs text-gray-500`}>
      {body}
    </div>
  );
}

/** One side of a side-by-side row: number cell and text cell. */
function SideCells({ side, kind }: { side: LineSide | null; kind: RowKind }) {
  if (kind === "equal") {
    return (
      <>
        <span className={NUMBER}>{side?.no}</span>
        <span className={TEXT}>
          <LineText text={side?.text ?? ""} word="" />
        </span>
      </>
    );
  }
  if (!side) {
    const tint = kind === "modified" ? "bg-diff-modified/40" : "";
    return (
      <>
        <span className={`${NUMBER} ${tint} diff-filler`} />
        <span className={`${TEXT} ${tint} diff-filler`} />
      </>
    );
  }
  return (
    <>
      <span className={`${NUMBER} ${ROW_BG[kind]}`}>{side.no}</span>
      <span className={`${TEXT} ${ROW_BG[kind]}`}>
        <LineText text={side.text} segments={side.segments} word={WORD_BG[kind]} />
      </span>
    </>
  );
}

const SPLIT_GRID = "grid grid-cols-[3.25rem_minmax(0,1fr)_0.75rem_3.25rem_minmax(0,1fr)]";
const UNIFIED_GRID = "grid grid-cols-[3.25rem_3.25rem_1.25rem_minmax(0,1fr)]";

/** Inputs that don't take text: F7 still steps through differences when one has focus. */
const NON_TEXT_INPUTS = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);

/** True when a key press belongs to a field the user is typing in. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("textarea, [contenteditable=true]")) return true;
  const input = target.closest("input");
  return input !== null && !NON_TEXT_INPUTS.has(input.type);
}

const noneExpanded = () => ({ split: new Set<number>(), unified: new Set<number>() });

/** Line numbers as data attributes on a row's wrapper, for tests (display:contents, so nothing visual). */
function lineNos(oldNo: number | null | undefined, newNo: number | null | undefined) {
  return { ...(oldNo != null ? { "data-old": oldNo } : {}), ...(newNo != null ? { "data-new": newNo } : {}) };
}

/** True for the first row of a change block: the target of prev/next navigation. */
function isFirstOfBlock(items: ReadonlyArray<{ kind: string; block?: number | null }>, index: number): boolean {
  const block = items[index]?.block;
  if (block === undefined || block === null) return false;
  return items[index - 1]?.block !== block;
}

/**
 * Side-by-side diff in the style of JetBrains IDEs: aligned rows with filler
 * where a side has no line, gray deletions, green insertions, blue modified
 * blocks with word-level highlights, a center band joining each block, folded
 * unchanged runs, and F7 / Shift+F7 to step between differences.
 */
export function DiffView({ diff, leftLabel, rightLabel }: Props) {
  const layout = useAppStore((s) => s.diffLayout);
  const setLayout = useAppStore((s) => s.setDiffLayout);
  const collapse = useAppStore((s) => s.diffCollapseUnchanged);
  const setCollapse = useAppStore((s) => s.setDiffCollapseUnchanged);

  const model = useMemo(() => parseUnifiedDiff(diff), [diff]);
  const unified = useMemo(() => toUnified(model), [model]);
  // Opened folds, per layout: a fold is keyed by the index of its first hidden
  // item, and side-by-side rows and unified lines are indexed differently.
  const [expanded, setExpanded] = useState<Record<typeof layout, ReadonlySet<number>>>(noneExpanded);
  const [current, setCurrent] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  // A new diff starts folded again, at its first difference.
  useEffect(() => {
    setExpanded(noneExpanded());
    setCurrent(0);
  }, [diff]);

  const expand = (start: number) => setExpanded((prev) => ({ ...prev, [layout]: new Set(prev[layout]).add(start) }));

  const goTo = useCallback(
    (block: number) => {
      if (model.blockCount === 0) return;
      const next = (block + model.blockCount) % model.blockCount;
      setCurrent(next);
      scrollRef.current
        ?.querySelector(`[data-block-start="${next}"]`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
    [model.blockCount],
  );

  // Show the first difference when a diff arrives or the layout changes.
  useEffect(() => {
    if (model.blockCount === 0) return;
    const frame = requestAnimationFrame(() =>
      scrollRef.current?.querySelector('[data-block-start="0"]')?.scrollIntoView({ block: "center" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [model, layout]);

  // F7 / Shift+F7, as in JetBrains, unless typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "F7") return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      goTo(current + (e.shiftKey ? -1 : 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, goTo]);

  if (model.binary) {
    return <p className="px-6 py-4 text-sm text-gray-500">Binary file: there are no lines to compare.</p>;
  }
  if (model.rows.length === 0) {
    return <p className="px-6 py-4 text-sm text-gray-500">No differences.</p>;
  }

  const foldOptions = { expanded: expanded[layout], context: 3, minRun: 8 };
  const noFold = { context: 0, minRun: Number.POSITIVE_INFINITY };

  const segmentButton = (value: typeof layout, label: string) => (
    <button
      type="button"
      onClick={() => setLayout(value)}
      aria-pressed={layout === value}
      className={`px-2.5 py-0.5 ${layout === value ? "bg-gray-750 text-gray-100" : "text-gray-400 hover:text-gray-200"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-1.5 text-xs text-gray-400">
        <span>
          {model.blockCount === 0 ? "No differences" : `${model.blockCount} ${model.blockCount === 1 ? "difference" : "differences"}`}
        </span>
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => goTo(current - 1)}
            disabled={model.blockCount === 0}
            title="Previous difference (Shift+F7)"
            aria-label="Previous difference"
            className="rounded px-1.5 py-0.5 hover:bg-gray-850 hover:text-gray-200 disabled:opacity-40"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => goTo(current + 1)}
            disabled={model.blockCount === 0}
            title="Next difference (F7)"
            aria-label="Next difference"
            className="rounded px-1.5 py-0.5 hover:bg-gray-850 hover:text-gray-200 disabled:opacity-40"
          >
            ↓
          </button>
        </div>
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={collapse}
            onChange={(e) => setCollapse(e.target.checked)}
            className="accent-link"
          />
          Collapse unchanged
        </label>
        <div className="ml-auto flex overflow-hidden rounded border border-line" role="group" aria-label="Diff layout">
          {segmentButton("split", "Side-by-side")}
          {segmentButton("unified", "Unified")}
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto bg-bg-base font-mono text-[13px] leading-[1.6]">
        {layout === "split" ? (
          <>
            <div className={`${SPLIT_GRID} sticky top-0 z-10 border-b border-line bg-bg-app font-sans text-xs text-gray-400`}>
              <span className="col-span-2 px-3 py-1.5">{leftLabel}</span>
              <span className="border-x border-line" />
              <span className="col-span-2 px-3 py-1.5">{rightLabel}</span>
            </div>
            <div className={SPLIT_GRID}>
              {(collapse ? foldUnchanged(model.rows, (r) => r.kind === "equal", foldOptions) : foldUnchanged(model.rows, () => false, noFold)).map(
                (entry: Folded<DiffRow | GapRow>) => {
                  if (entry.kind === "fold") {
                    return <FoldBar key={`f${entry.start}`} count={entry.count} onExpand={() => expand(entry.start)} colSpan="col-span-5" />;
                  }
                  const row = entry.item;
                  if (row.kind === "gap") return <FoldBar key={`g${entry.index}`} count={row.count} colSpan="col-span-5" />;
                  const first = isFirstOfBlock(model.rows, entry.index);
                  const band = row.kind === "equal" ? "border-x border-line/70" : `${MARK_BG[row.kind]} opacity-60`;
                  // The anchor sits on a real cell: a display:contents wrapper has no box to scroll to.
                  return (
                    <div key={entry.index} className="contents" data-kind={row.kind} {...lineNos(row.left?.no, row.right?.no)}>
                      <SideCells side={row.left} kind={row.kind} />
                      <span className={band} aria-hidden="true" {...(first ? { "data-block-start": row.block } : {})} />
                      <SideCells side={row.right} kind={row.kind} />
                    </div>
                  );
                },
              )}
            </div>
          </>
        ) : (
          <div className={UNIFIED_GRID}>
            {(collapse
              ? foldUnchanged(unified, (l) => l.kind === "equal", foldOptions)
              : foldUnchanged(unified, () => false, noFold)
            ).map((entry: Folded<UnifiedLine | GapRow>) => {
              if (entry.kind === "fold") {
                return <FoldBar key={`f${entry.start}`} count={entry.count} onExpand={() => expand(entry.start)} colSpan="col-span-4" />;
              }
              const line = entry.item;
              if (line.kind === "gap") return <FoldBar key={`g${entry.index}`} count={line.count} colSpan="col-span-4" />;
              const kind = line.kind === "removed" ? "deleted" : line.kind === "added" ? "added" : null;
              const bg = kind ? ROW_BG[kind] : "";
              const first = isFirstOfBlock(unified, entry.index);
              return (
                <div key={entry.index} className="contents" data-kind={line.kind} {...lineNos(line.oldNo, line.newNo)}>
                  <span className={`${NUMBER} ${bg}`} {...(first ? { "data-block-start": line.block } : {})}>
                    {line.oldNo}
                  </span>
                  <span className={`${NUMBER} ${bg}`}>{line.newNo}</span>
                  <span className={`select-none text-center text-gray-500 ${bg}`}>
                    {line.kind === "removed" ? "−" : line.kind === "added" ? "+" : ""}
                  </span>
                  <span className={`${TEXT} ${bg}`}>
                    <LineText text={line.text} segments={line.segments} word={kind ? WORD_BG[kind] : ""} />
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
