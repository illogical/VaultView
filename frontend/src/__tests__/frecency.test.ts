import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  MODIFIED_BOOST,
  type UsageEntry,
  applyEvent,
  decay,
  modifiedBoost,
  rankOf,
} from "../lib/frecency.js";

const T0 = Date.UTC(2026, 11, 1);

describe("frecency", () => {
  it("halves use every 14 days", () => {
    expect(decay(4, T0, T0 + 14 * DAY_MS)).toBeCloseTo(2);
    expect(decay(4, T0, T0 + 42 * DAY_MS)).toBeCloseTo(0.5);
  });

  it("weighs an edit as three views", () => {
    const view = applyEvent(undefined, "a.md", "view", T0);
    const edit = applyEvent(undefined, "a.md", "edit", T0);
    expect(edit.score).toBe(3 * view.score);
    expect(edit.edits).toBe(1);
    expect(view.views).toBe(1);
  });

  it("decays the old score before adding", () => {
    let e: UsageEntry = applyEvent(undefined, "a.md", "edit", T0);
    e = applyEvent(e, "a.md", "view", T0 + 14 * DAY_MS);
    expect(e.score).toBeCloseTo(2.5);
    expect(e.scoreAt).toBe(T0 + 14 * DAY_MS);
    expect(e.weeks.at(-1)).toBe(2);
    expect(e.count30d).toBe(2);
  });

  it("boosts recently modified files, halving every 7 days", () => {
    expect(modifiedBoost(T0, T0)).toBe(MODIFIED_BOOST);
    expect(modifiedBoost(T0, T0 + 7 * DAY_MS)).toBeCloseTo(MODIFIED_BOOST / 2);
    expect(modifiedBoost(undefined, T0)).toBe(0);
  });

  it("ranks by use plus the boost, and old use fades on its own", () => {
    const used = applyEvent(undefined, "a.md", "view", T0);
    expect(rankOf(used, undefined, T0)).toBe(1);
    expect(rankOf(used, T0, T0)).toBe(1 + MODIFIED_BOOST);
    expect(rankOf(used, undefined, T0 + 365 * DAY_MS)).toBeLessThan(0.001);
  });
});
