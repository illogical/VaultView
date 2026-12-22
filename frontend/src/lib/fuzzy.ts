/**
 * Fuzzy matching for the search palette
 * (docs/features/2026-12-22-search-palette-and-usage-ranking.md).
 *
 * A query matches when its characters appear in order (a subsequence). The
 * best alignment is found with a small dynamic program, scored with bonuses
 * for consecutive characters, word starts and matching case, and a small
 * penalty for gaps. A match is put in a **tier** first. The palette sorts by
 * tier before anything else, so usage can never lift a weaker kind of match
 * over a stronger one.
 */

/**
 * 0 exact name · 1 name prefix · 2 contiguous in the name · 3 contiguous in the
 * path (a folder name) · 4 subsequence in the name · 5 subsequence in the path.
 * A folder hit (3) beats letters scattered across a long name (4): "archive"
 * finds 99-Archive's files before "omARCHy … customIzation … dEvelopment".
 */
export type MatchTier = 0 | 1 | 2 | 3 | 4 | 5;

/** Half-open [start, end) character ranges. */
export type Range = readonly [number, number];

export interface FuzzyMatch {
  tier: MatchTier;
  score: number;
  /** Matched ranges in `name`. */
  nameRanges: Range[];
  /** Matched ranges in `path` (path matches, and queries with a "/"). */
  pathRanges: Range[];
}

export interface SubsequenceMatch {
  score: number;
  positions: number[];
}

const SCORE_MATCH = 16;
const BONUS_CONSECUTIVE = 14;
const BONUS_BOUNDARY = 10;
const BONUS_FIRST_CHAR = 6;
const BONUS_CASE = 1;
const PENALTY_GAP_START = 3;
const PENALTY_GAP = 1;
/** A match in the file name is worth more than the same match in the path. */
const BONUS_NAME = 40;

const SEPARATORS = new Set(["/", "-", "_", ".", " "]);

function isSeparator(ch: string | undefined): boolean {
  return ch !== undefined && SEPARATORS.has(ch);
}

/** A space in the query stands for any separator, so "sample draft" finds sample-draft. */
function charMatches(q: string, t: string): boolean {
  return q === t || (q === " " && SEPARATORS.has(t));
}

function boundaryBonus(text: string, i: number): number {
  if (i === 0) return BONUS_BOUNDARY;
  const prev = text[i - 1]!;
  const cur = text[i]!;
  if (isSeparator(prev)) return BONUS_BOUNDARY;
  // camelCase and a letter→digit step are word starts too.
  if (prev >= "a" && prev <= "z" && cur >= "A" && cur <= "Z") return BONUS_BOUNDARY;
  if (!(prev >= "0" && prev <= "9") && cur >= "0" && cur <= "9") return BONUS_BOUNDARY / 2;
  return 0;
}

/** Quick in-order check before the scoring pass. */
export function isSubsequence(query: string, text: string): boolean {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let j = 0;
  for (let i = 0; i < t.length && j < q.length; i++) if (charMatches(q[j]!, t[i]!)) j++;
  return j === q.length;
}

/**
 * The best-scoring in-order alignment of `query` in `text`, or null. O(query ×
 * text): for each query character, a sweep keeps the best "consecutive" and
 * "after a gap" predecessors.
 */
export function matchSubsequence(query: string, text: string): SubsequenceMatch | null {
  const m = query.length;
  const n = text.length;
  if (m === 0 || m > n || !isSubsequence(query, text)) return null;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  const NONE = -Infinity;

  let prev = new Float64Array(n).fill(NONE);
  const from: Int32Array[] = [];
  for (let j = 0; j < m; j++) {
    const cur = new Float64Array(n).fill(NONE);
    const back = new Int32Array(n).fill(-1);
    // Best predecessor that leaves a gap of at least one character.
    let gapBest = NONE;
    let gapFrom = -1;
    for (let i = 0; i < n; i++) {
      if (j > 0 && i >= 2) {
        const k = i - 2;
        const opened = prev[k]! - PENALTY_GAP_START;
        const extended = gapBest - PENALTY_GAP;
        if (opened >= extended) {
          gapBest = opened;
          gapFrom = k;
        } else {
          gapBest = extended;
        }
      }
      if (!charMatches(q[j]!, t[i]!)) continue;
      let base = SCORE_MATCH + boundaryBonus(text, i);
      if (query[j] === text[i]) base += BONUS_CASE;
      if (j === 0) {
        // A late first match costs a little, so "draft" prefers the start of a word near the front.
        cur[i] = base + (i === 0 ? BONUS_FIRST_CHAR : 0) - Math.min(i, 20) * 0.1;
        continue;
      }
      const consecutive = i >= 1 && prev[i - 1]! !== NONE ? prev[i - 1]! + BONUS_CONSECUTIVE : NONE;
      if (consecutive >= gapBest && consecutive !== NONE) {
        cur[i] = consecutive + base;
        back[i] = i - 1;
      } else if (gapBest !== NONE) {
        cur[i] = gapBest + base;
        back[i] = gapFrom;
      }
    }
    from.push(back);
    prev = cur;
  }

  let end = -1;
  let best = NONE;
  for (let i = 0; i < n; i++) {
    if (prev[i]! > best) {
      best = prev[i]!;
      end = i;
    }
  }
  if (end < 0) return null;
  const positions = new Array<number>(m);
  for (let j = m - 1, i = end; j >= 0; j--) {
    positions[j] = i;
    i = from[j]![i]!;
  }
  return { score: best, positions };
}

/** Sorted positions as merged ranges. */
export function toRanges(positions: readonly number[]): Range[] {
  const ranges: [number, number][] = [];
  for (const p of positions) {
    const last = ranges.at(-1);
    if (last && last[1] === p) last[1] = p + 1;
    else ranges.push([p, p + 1]);
  }
  return ranges;
}

const norm = (s: string) => s.toLowerCase().replace(/[-_ ]+/g, " ").trim();

// The AgentVault date prefix (lib/vault-filename.ts): YYYY-MM-DD_ and an optional HH-MM-SS-.
const STAMP_PREFIX = /^\d{4}-\d{2}-\d{2}_(?:\d{2}-\d{2}-\d{2}[-_])?/;

function nameTier(query: string, name: string): 0 | 1 | 2 | 4 {
  const q = norm(query);
  const base = name.replace(/\.[^.]+$/, "");
  const stem = base.replace(STAMP_PREFIX, "");
  const candidates = [norm(name), norm(base), norm(stem)];
  if (candidates.includes(q)) return 0;
  if (candidates.slice(1).some((c) => c.startsWith(q))) return 1;
  if (candidates[0]!.includes(q)) return 2;
  return 4;
}

/**
 * Matches `query` against a file: the name first, then the path. A query
 * with a "/" is matched against the whole path (tier 2 when contiguous, else 4).
 */
export function fuzzyMatch(query: string, name: string, path: string): FuzzyMatch | null {
  const q = query.trim();
  if (!q) return null;

  if (q.includes("/")) {
    const hit = matchSubsequence(q, path);
    if (!hit) return null;
    const contiguous = norm(path).includes(norm(q));
    return { tier: contiguous ? 2 : 4, score: hit.score, nameRanges: [], pathRanges: toRanges(hit.positions) };
  }

  const inName = matchSubsequence(q, name);
  const tier = inName ? nameTier(q, name) : null;
  // Shorter names win ties: "plan" in plan.md beats it in a long title.
  const nameHit = (t: MatchTier): FuzzyMatch => ({
    tier: t,
    score: inName!.score + BONUS_NAME - name.length * 0.05,
    nameRanges: toRanges(inName!.positions),
    pathRanges: [],
  });
  if (tier !== null && tier < 4) return nameHit(tier);

  const inPath = matchSubsequence(q, path);
  if (inPath && norm(path).includes(norm(q))) {
    return { tier: 3, score: inPath.score, nameRanges: [], pathRanges: toRanges(inPath.positions) };
  }
  if (tier !== null) return nameHit(tier);
  if (!inPath) return null;
  return { tier: 5, score: inPath.score, nameRanges: [], pathRanges: toRanges(inPath.positions) };
}
