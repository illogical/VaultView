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
