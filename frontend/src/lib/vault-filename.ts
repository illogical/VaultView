export interface VaultFilename {
  /** The readable part of the name: the slug with dashes and underscores as spaces. */
  title: string;
  /** The date stamp, with time when the name carries one ("2026-12-17 22:09"); null when the name has none. */
  stamp: string | null;
}

// AgentVault names files YYYY-MM-DD_slug.md or YYYY-MM-DD_HH-MM-SS-slug.md.
const STAMPED = /^(\d{4}-\d{2}-\d{2})_(?:(\d{2})-(\d{2})-\d{2}(?:[-_]|$))?(.*)$/;

/**
 * Splits a vault filename into a title and a date stamp, so the file column
 * can show the title on its own line instead of truncating the whole name.
 * Names that don't start with a date come back as the bare name.
 */
export function parseVaultFilename(name: string): VaultFilename {
  const base = name.replace(/\.md$/i, "");
  const match = STAMPED.exec(base);
  if (!match) return { title: base, stamp: null };
  const [, date, hh, mm, rest = ""] = match;
  const stamp = hh && mm ? `${date} ${hh}:${mm}` : (date ?? null);
  const title = rest.replace(/[-_]+/g, " ").trim();
  return { title: title || base, stamp };
}

type Range = readonly [number, number];

export interface VaultFilenameDisplay extends VaultFilename {
  /** `ranges` in the raw name, moved onto `title` (characters that don't appear there are dropped). */
  titleRanges: (ranges: readonly Range[]) => Range[];
  /** `ranges` in the raw name, moved onto `stamp`. */
  stampRanges: (ranges: readonly Range[]) => Range[];
}

function mapRanges(ranges: readonly Range[], map: (i: number) => number): Range[] {
  const out: [number, number][] = [];
  for (const [start, end] of ranges) {
    for (let i = start; i < end; i++) {
      const j = map(i);
      if (j < 0) continue;
      const last = out.at(-1);
      if (last && (last[1] === j || last[1] - 1 === j)) last[1] = Math.max(last[1], j + 1);
      else out.push([j, j + 1]);
    }
  }
  return out;
}

/**
 * parseVaultFilename plus a way to carry match highlights from the raw name
 * (where the search palette matches) onto the title and stamp it shows.
 */
export function vaultFilenameDisplay(name: string): VaultFilenameDisplay {
  const parsed = parseVaultFilename(name);
  const base = name.replace(/\.md$/i, "");
  const match = STAMPED.exec(base);
  const none = (): Range[] => [];
  if (!match || parsed.title === base) {
    return { ...parsed, titleRanges: (r) => mapRanges(r, (i) => (i < base.length ? i : -1)), stampRanges: none };
  }

  const rest = match[4] ?? "";
  const restStart = base.length - rest.length;
  // Rebuild the title as parseVaultFilename does (runs of -/_ become one space, then trim), recording each index.
  const toTitle = new Array<number>(base.length).fill(-1);
  let built = "";
  for (let k = 0; k < rest.length; k++) {
    const ch = rest[k]!;
    if (ch === "-" || ch === "_") {
      if (!built.endsWith(" ")) built += " ";
      toTitle[restStart + k] = built.length - 1;
    } else {
      built += ch;
      toTitle[restStart + k] = built.length - 1;
    }
  }
  const lead = built.length - built.trimStart().length;
  const kept = built.trim().length;
  const titleMap = (i: number) => {
    const j = (toTitle[i] ?? -1) - lead;
    return j >= 0 && j < kept ? j : -1;
  };
  // The stamp keeps the name's positions: "2026-12-17_22-09…" → "2026-12-17 22:09".
  const timed = match[2] !== undefined;
  const stampMap = (i: number) => (i < 10 || (timed && [11, 12, 14, 15].includes(i)) ? i : -1);
  return { ...parsed, titleRanges: (r) => mapRanges(r, titleMap), stampRanges: (r) => mapRanges(r, stampMap) };
}
