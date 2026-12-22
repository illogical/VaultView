/**
 * Widths for the browser's folder column chain (root → … → current, then the
 * files column). docs/features/2026-12-22-folder-column-chain-and-tree-cache.md:
 * fit at natural width, else shrink toward the minimum, else collapse middle
 * ancestors to rails (shallowest first), else scroll with the root pinned.
 */

/** 10rem: the narrowest a folder column gets before it collapses to a rail. */
export const COLUMN_MIN = 160;
/** 18rem: the widest a folder column gets; longer names truncate. */
export const COLUMN_MAX = 288;
/** 2rem: a collapsed ancestor column. */
export const RAIL_WIDTH = 32;
/** 18rem: the files column never gets narrower than this. */
export const FILES_MIN = 288;

/** Natural width for a column, from its longest name (text-sm averages ~7.5px a character) plus row chrome. */
export function estimateColumnWidth(names: readonly string[]): number {
  const longest = names.reduce((max, name) => Math.max(max, name.length), 0);
  return Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, Math.round(longest * 7.5 + 72)));
}

export interface ColumnPlan {
  /** Width per folder column, in px (RAIL_WIDTH for a rail). */
  widths: number[];
  /** True where the column is collapsed to a rail. */
  rails: boolean[];
  /** The row is wider than the container: it scrolls, with the root pinned. */
  scroll: boolean;
}

/** Widths for the non-rail columns, shrunk in proportion to how far each is above the minimum. */
function fit(natural: readonly number[], rails: readonly boolean[], available: number): number[] | null {
  const open = natural.map((w, i) => (rails[i] ? 0 : w));
  const openCount = rails.filter((r) => !r).length;
  const minTotal = openCount * COLUMN_MIN;
  const naturalTotal = open.reduce((a, b) => a + b, 0);
  if (naturalTotal <= available) return natural.map((w, i) => (rails[i] ? RAIL_WIDTH : w));
  if (minTotal > available) return null;
  const ratio = (available - minTotal) / (naturalTotal - minTotal);
  return natural.map((w, i) => (rails[i] ? RAIL_WIDTH : Math.floor(COLUMN_MIN + (w - COLUMN_MIN) * ratio)));
}

/**
 * `natural` holds each folder column's natural width; column 0 is the root
 * and the last is the one beside the files. Neither ever becomes a rail.
 * `expanded` holds middle columns the user reopened from a rail.
 */
export function planColumns(
  containerWidth: number,
  natural: readonly number[],
  expanded: ReadonlySet<number> = new Set(),
): ColumnPlan {
  const rails = natural.map(() => false);
  const railCount = () => rails.filter(Boolean).length;
  const available = () => containerWidth - FILES_MIN - railCount() * RAIL_WIDTH;

  let widths = fit(natural, rails, available());
  // Middle ancestors, shallowest first, skipping any the user expanded.
  const candidates = natural.map((_, i) => i).filter((i) => i > 0 && i < natural.length - 1 && !expanded.has(i));
  for (const i of candidates) {
    if (widths) break;
    rails[i] = true;
    widths = fit(natural, rails, available());
  }
  if (widths) return { widths, rails, scroll: false };
  return { widths: natural.map((w, i) => (rails[i] ? RAIL_WIDTH : Math.min(w, COLUMN_MIN))), rails, scroll: true };
}
