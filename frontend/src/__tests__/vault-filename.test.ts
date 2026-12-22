import { describe, expect, it } from "vitest";
import { parseVaultFilename } from "../lib/vault-filename.js";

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
