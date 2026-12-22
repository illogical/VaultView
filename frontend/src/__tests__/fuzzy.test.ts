import { describe, expect, it } from "vitest";
import { fuzzyMatch, isSubsequence, matchSubsequence, toRanges } from "../lib/fuzzy.js";

const name = "2026-12-22_search-palette-and-usage-ranking.md";
const path = `docs/features/${name}`;

describe("matchSubsequence", () => {
  it("needs every character, in order", () => {
    expect(matchSubsequence("spr", "search-palette-ranking")).not.toBeNull();
    expect(matchSubsequence("rps", "search-palette-ranking")).toBeNull();
    expect(matchSubsequence("", "abc")).toBeNull();
    expect(matchSubsequence("abcd", "abc")).toBeNull();
    expect(isSubsequence("SPR", "search-palette-ranking")).toBe(true);
  });

  it("prefers consecutive characters and word starts", () => {
    // "pal" should land on "palette", not p…a…l scattered across the text.
    const hit = matchSubsequence("pal", "pxaxl-palette")!;
    expect(hit.positions).toEqual([6, 7, 8]);
    const start = matchSubsequence("ur", "usage-ranking")!;
    expect(start.positions).toEqual([0, 6]); // u(sage) r(anking): both word starts
  });

  it("treats camelCase humps as word starts", () => {
    const hit = matchSubsequence("fb", "FileBrowserPanel.tsx")!;
    expect(hit.positions).toEqual([0, 4]);
  });

  it("lets a space match any separator", () => {
    expect(matchSubsequence("sample draft", "sample-draft.md")!.positions).toHaveLength(12);
  });

  it("scores a tight match above a scattered one", () => {
    const tight = matchSubsequence("plan", "plan.md")!;
    const loose = matchSubsequence("plan", "p-l-a-n.md")!;
    expect(tight.score).toBeGreaterThan(loose.score);
  });
});

describe("toRanges", () => {
  it("merges runs", () => {
    expect(toRanges([0, 1, 2, 5, 7, 8])).toEqual([
      [0, 3],
      [5, 6],
      [7, 9],
    ]);
  });
});

describe("fuzzyMatch tiers", () => {
  it("0: the exact name, with or without stamp and extension", () => {
    expect(fuzzyMatch("README.md", "README.md", "README.md")!.tier).toBe(0);
    expect(fuzzyMatch("readme", "README.md", "README.md")!.tier).toBe(0);
    expect(fuzzyMatch("search palette and usage ranking", name, path)!.tier).toBe(0);
  });

  it("1: a prefix of the name or of the title after the stamp", () => {
    expect(fuzzyMatch("search", name, path)!.tier).toBe(1);
    expect(fuzzyMatch("2026-12", name, path)!.tier).toBe(1);
  });

  it("2: contiguous inside the name", () => {
    expect(fuzzyMatch("usage", name, path)!.tier).toBe(2);
  });

  it("3: contiguous in the path (a folder name)", () => {
    const m = fuzzyMatch("feat", name, path)!;
    expect(m.tier).toBe(3);
    expect(m.nameRanges).toEqual([]);
    expect(m.pathRanges).toEqual([[5, 9]]);
  });

  it("4: a subsequence of the name", () => {
    expect(fuzzyMatch("spur", name, path)!.tier).toBe(4);
  });

  it("5: a subsequence of the path only", () => {
    expect(fuzzyMatch("dcft", name, path)!.tier).toBe(5);
  });

  it("a folder hit beats letters scattered across a long name", () => {
    const scattered = fuzzyMatch("archive", "omarchy-v4-customization-and-development-guide.md", "20-Knowledge/omarchy-v4-customization-and-development-guide.md")!;
    const inFolder = fuzzyMatch("archive", "temporary-agreement.md", "99-Archive/temporary-agreement.md")!;
    expect(scattered.tier).toBe(4);
    expect(inFolder.tier).toBe(3);
  });

  it("a query with / is matched against the whole path", () => {
    const m = fuzzyMatch("features/2026", name, path)!;
    expect(m.tier).toBe(2);
    expect(m.pathRanges[0]).toEqual([5, 18]);
    expect(fuzzyMatch("dfs/srch", name, path)!.tier).toBe(4);
  });

  it("returns the name ranges for highlighting", () => {
    expect(fuzzyMatch("usage", name, path)!.nameRanges).toEqual([[30, 35]]);
  });

  it("a name match beats a path-only match on score too", () => {
    const inName = fuzzyMatch("notes", "notes.md", "a/notes.md")!;
    const inPath = fuzzyMatch("notes", "x.md", "notes/x.md")!;
    expect(inName.score).toBeGreaterThan(inPath.score);
  });

  it("no match, and a blank query, give null", () => {
    expect(fuzzyMatch("zzz", name, path)).toBeNull();
    expect(fuzzyMatch("   ", name, path)).toBeNull();
  });
});
