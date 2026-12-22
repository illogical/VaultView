import { describe, expect, it } from "vitest";
import { COLUMN_MAX, COLUMN_MIN, FILES_MIN, RAIL_WIDTH, estimateColumnWidth, planColumns } from "../lib/column-layout.js";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("estimateColumnWidth", () => {
  it("clamps between the minimum and maximum", () => {
    expect(estimateColumnWidth(["a"])).toBe(COLUMN_MIN);
    expect(estimateColumnWidth(["display-real-time-request-duration-during-model-processing-2"])).toBe(COLUMN_MAX);
    const mid = estimateColumnWidth(["20-Knowledge-base"]);
    expect(mid).toBeGreaterThan(COLUMN_MIN);
    expect(mid).toBeLessThan(COLUMN_MAX);
  });
});

describe("planColumns", () => {
  const natural = [220, 240, 200, 260];

  it("keeps natural widths when everything fits", () => {
    const plan = planColumns(2400, natural);
    expect(plan).toEqual({ widths: natural, rails: [false, false, false, false], scroll: false });
  });

  it("shrinks toward the minimum before collapsing anything", () => {
    const width = sum(natural) + FILES_MIN - 120;
    const plan = planColumns(width, natural);
    expect(plan.rails).toEqual([false, false, false, false]);
    expect(plan.scroll).toBe(false);
    expect(sum(plan.widths) + FILES_MIN).toBeLessThanOrEqual(width);
    plan.widths.forEach((w) => expect(w).toBeGreaterThanOrEqual(COLUMN_MIN));
  });

  it("collapses middle ancestors, shallowest first; root and current never", () => {
    // Room for three columns at the minimum plus one rail.
    const width = 3 * COLUMN_MIN + RAIL_WIDTH + FILES_MIN;
    const plan = planColumns(width, natural);
    expect(plan.rails).toEqual([false, true, false, false]);
    expect(plan.scroll).toBe(false);

    const tighter = planColumns(2 * COLUMN_MIN + 2 * RAIL_WIDTH + FILES_MIN, natural);
    expect(tighter.rails).toEqual([false, true, true, false]);
  });

  it("scrolls when even rails don't fit", () => {
    const plan = planColumns(400, natural);
    expect(plan.scroll).toBe(true);
    expect(plan.rails[0]).toBe(false);
    expect(plan.rails.at(-1)).toBe(false);
  });

  it("respects a rail the user expanded", () => {
    const width = 3 * COLUMN_MIN + RAIL_WIDTH + FILES_MIN;
    const plan = planColumns(width, natural, new Set([1]));
    expect(plan.rails).toEqual([false, false, true, false]);
  });

  it("never collapses a two-column chain", () => {
    const plan = planColumns(300, [200, 200]);
    expect(plan.rails).toEqual([false, false]);
    expect(plan.scroll).toBe(true);
  });
});
