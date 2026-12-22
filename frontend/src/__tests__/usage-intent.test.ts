import { describe, expect, it } from "vitest";
import { DWELL_MS, type Visit, onSave, onTick, onVisit } from "../lib/usage-intent.js";

const T0 = 1_000_000;

describe("usage intent", () => {
  it("counts a palette or Recent open at once", () => {
    for (const via of ["palette", "recent"] as const) {
      const step = onVisit(null, "a.md", via, T0);
      expect(step.events).toEqual([{ path: "a.md", kind: "view" }]);
      expect(onTick(step.visit, T0 + DWELL_MS).events).toEqual([]); // once per visit
    }
  });

  it("counts any other open only after 10 s", () => {
    const step = onVisit(null, "a.md", "other", T0);
    expect(step.events).toEqual([]);
    expect(onTick(step.visit, T0 + DWELL_MS - 1).events).toEqual([]);
    const tick = onTick(step.visit, T0 + DWELL_MS);
    expect(tick.events).toEqual([{ path: "a.md", kind: "view" }]);
    expect(onTick(tick.visit, T0 + 5 * DWELL_MS).events).toEqual([]);
  });

  it("never counts files passed through quickly (arrowing in the browser)", () => {
    let visit: Visit | null = null;
    const events = [];
    for (const [i, path] of ["a.md", "b.md", "c.md", "d.md"].entries()) {
      const step = onVisit(visit, path, "other", T0 + i * 2000);
      events.push(...step.events, ...onTick(step.visit, T0 + i * 2000 + 1500).events);
      visit = step.visit;
    }
    expect(events).toEqual([]);
  });

  it("restarts the dwell when the file changes", () => {
    const a = onVisit(null, "a.md", "other", T0);
    const b = onVisit(a.visit, "b.md", "other", T0 + 9000);
    expect(onTick(b.visit, T0 + DWELL_MS + 1).events).toEqual([]);
    expect(onTick(b.visit, T0 + 9000 + DWELL_MS).events).toEqual([{ path: "b.md", kind: "view" }]);
  });

  it("a palette re-open of the open file counts if the dwell hadn't", () => {
    const a = onVisit(null, "a.md", "other", T0);
    expect(onVisit(a.visit, "a.md", "palette", T0 + 1000).events).toEqual([{ path: "a.md", kind: "view" }]);
    expect(onVisit(a.visit, "a.md", "other", T0 + 1000).events).toEqual([]);
  });

  it("counts one edit per visit", () => {
    const a = onVisit(null, "a.md", "other", T0);
    const first = onSave(a.visit, "a.md", T0 + 100);
    expect(first.events).toEqual([{ path: "a.md", kind: "edit" }]);
    expect(onSave(first.visit, "a.md", T0 + 200).events).toEqual([]);
    // A new visit can count again.
    const again = onVisit(onVisit(first.visit, "b.md", "other", T0).visit, "a.md", "other", T0 + 300);
    expect(onSave(again.visit, "a.md", T0 + 400).events).toHaveLength(1);
  });

  it("closing the visit stops the dwell", () => {
    const a = onVisit(null, "a.md", "other", T0);
    const closed = onVisit(a.visit, null, "other", T0 + 1);
    expect(closed.visit).toBeNull();
    expect(onTick(closed.visit, T0 + DWELL_MS).events).toEqual([]);
  });
});
