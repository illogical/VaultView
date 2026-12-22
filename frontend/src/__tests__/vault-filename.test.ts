import { describe, expect, it } from "vitest";
import { parseVaultFilename, vaultFilenameDisplay } from "../lib/vault-filename.js";

describe("parseVaultFilename", () => {
  it("splits a dated name into title and date", () => {
    expect(parseVaultFilename("2026-04-17_openclaw-hermes-research-report.md")).toEqual({
      title: "openclaw hermes research report",
      stamp: "2026-04-17",
    });
  });

  it("keeps the time from a timestamped name", () => {
    expect(parseVaultFilename("2026-12-17_22-09-14-personal_notes.md")).toEqual({
      title: "personal notes",
      stamp: "2026-12-17 22:09",
    });
  });

  it("keeps the case and digits of the slug", () => {
    expect(parseVaultFilename("2026-04-21_lmeval-eval-objectives-v2.md").title).toBe("lmeval eval objectives v2");
  });

  it("doesn't take a slug that merely starts with digits for a time", () => {
    expect(parseVaultFilename("2026-04-12_10-steps.md")).toEqual({ title: "10 steps", stamp: "2026-04-12" });
  });

  it("returns undated names as they are, without the extension", () => {
    expect(parseVaultFilename("index.md")).toEqual({ title: "index", stamp: null });
    expect(parseVaultFilename("README")).toEqual({ title: "README", stamp: null });
  });

  it("falls back to the whole name when only a stamp is present", () => {
    expect(parseVaultFilename("2026-04-12.md")).toEqual({ title: "2026-04-12", stamp: null });
  });
});

describe("vaultFilenameDisplay", () => {
  it("moves name ranges onto the title and the stamp", () => {
    const name = "2026-12-17_22-09-33-search-palette.md";
    const d = vaultFilenameDisplay(name);
    expect(d.title).toBe("search palette");
    expect(d.stamp).toBe("2026-12-17 22:09");
    // "search" (20–26) and "-p" (26–28) in the name.
    expect(d.titleRanges([[20, 28]])).toEqual([[0, 8]]);
    expect(d.stampRanges([[0, 4], [11, 13]])).toEqual([[0, 4], [11, 13]]);
    expect(d.stampRanges([[16, 19]])).toEqual([]);
  });

  it("keeps positions for names without a stamp, dropping the extension", () => {
    const d = vaultFilenameDisplay("README.md");
    expect(d.titleRanges([[0, 3], [6, 9]])).toEqual([[0, 3]]);
    expect(d.stampRanges([[0, 3]])).toEqual([]);
  });

  it("collapses runs of separators like the title does", () => {
    const d = vaultFilenameDisplay("2026-01-01_a--b.md");
    expect(d.title).toBe("a b");
    expect(d.titleRanges([[11, 15]])).toEqual([[0, 3]]);
  });
});
