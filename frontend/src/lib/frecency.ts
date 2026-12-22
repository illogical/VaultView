/**
 * Usage ranking for the search palette
 * (docs/features/2026-12-22-search-palette-and-usage-ranking.md). The same
 * decay as the backend's usage store (src/services/usage.service.ts), so a
 * local update matches what the server will report.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const USAGE_HALF_LIFE_MS = 14 * DAY_MS;
/** Recently modified files (agents' writes included) get a boost that halves every 7 days. */
export const MODIFIED_HALF_LIFE_MS = 7 * DAY_MS;
/** A file modified just now ranks like one opened about twice. */
export const MODIFIED_BOOST = 2;
export const USAGE_WEIGHT = { view: 1, edit: 3 } as const;

export type UsageKind = keyof typeof USAGE_WEIGHT;

/** One file's usage, as GET /api/usage reports it (SPECIFICATION.md §4.5), with the time its score was taken. */
export interface UsageEntry {
  path: string;
  score: number;
  scoreAt: number;
  views: number;
  edits: number;
  lastAt: number;
  count30d: number;
  /** Events per week for the last 5 weeks, oldest first. */
  weeks: number[];
}

/** `score` (as of `at`) decayed to `now`. */
export function decay(score: number, at: number, now: number): number {
  return score * 2 ** (-Math.max(0, now - at) / USAGE_HALF_LIFE_MS);
}

/** The entry after one more event, as the server records it (without its 5-minute merge). */
export function applyEvent(entry: UsageEntry | undefined, path: string, kind: UsageKind, now: number): UsageEntry {
  const weeks = entry ? [...entry.weeks] : [0, 0, 0, 0, 0];
  weeks[weeks.length - 1] = (weeks.at(-1) ?? 0) + 1;
  return {
    path,
    score: (entry ? decay(entry.score, entry.scoreAt, now) : 0) + USAGE_WEIGHT[kind],
    scoreAt: now,
    views: (entry?.views ?? 0) + (kind === "view" ? 1 : 0),
    edits: (entry?.edits ?? 0) + (kind === "edit" ? 1 : 0),
    lastAt: now,
    count30d: (entry?.count30d ?? 0) + 1,
    weeks,
  };
}

export function modifiedBoost(mtimeMs: number | undefined, now: number): number {
  if (mtimeMs === undefined) return 0;
  return MODIFIED_BOOST * 2 ** (-Math.max(0, now - mtimeMs) / MODIFIED_HALF_LIFE_MS);
}

/** What breaks ties inside a match tier: decayed use plus the modified boost. */
export function rankOf(entry: UsageEntry | undefined, mtimeMs: number | undefined, now: number): number {
  return (entry ? decay(entry.score, entry.scoreAt, now) : 0) + modifiedBoost(mtimeMs, now);
}
