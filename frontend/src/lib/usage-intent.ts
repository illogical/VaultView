import type { UsageKind } from "./frecency.js";

/**
 * When an open counts as use (docs/features/2026-12-22-search-palette-and-usage-ranking.md).
 * A file opened from the palette or the Recent list counts at once. Any other
 * open counts only after the file has stayed open for 10 s, so arrowing
 * through files in the browser never counts. A save counts as an edit. Each
 * kind counts at most once per visit. Pure: it returns the events to send.
 */

export const DWELL_MS = 10_000;

/** How the file was reached. Only "palette" and "recent" show intent on their own. */
export type Via = "palette" | "recent" | "other";

export interface Visit {
  path: string;
  startedAt: number;
  viewSent: boolean;
  editSent: boolean;
}

export interface UsageEvent {
  path: string;
  kind: UsageKind;
}

export interface IntentStep {
  visit: Visit | null;
  events: UsageEvent[];
}

const IMMEDIATE: ReadonlySet<Via> = new Set(["palette", "recent"]);

/** The open file changed (or was opened again). null closes the visit. */
export function onVisit(current: Visit | null, path: string | null, via: Via, now: number): IntentStep {
  if (path === null) return { visit: null, events: [] };
  if (current && current.path === path) {
    // Re-opened from the palette while already open: that still shows intent.
    if (!current.viewSent && IMMEDIATE.has(via)) {
      return { visit: { ...current, viewSent: true }, events: [{ path, kind: "view" }] };
    }
    return { visit: current, events: [] };
  }
  const immediate = IMMEDIATE.has(via);
  return {
    visit: { path, startedAt: now, viewSent: immediate, editSent: false },
    events: immediate ? [{ path, kind: "view" }] : [],
  };
}

/** Time passed: a visit that reached 10 s counts as a view. */
export function onTick(current: Visit | null, now: number): IntentStep {
  if (!current || current.viewSent || now - current.startedAt < DWELL_MS) return { visit: current, events: [] };
  return { visit: { ...current, viewSent: true }, events: [{ path: current.path, kind: "view" }] };
}

/** A successful editor save of `path`. */
export function onSave(current: Visit | null, path: string, now: number): IntentStep {
  if (current && current.path === path) {
    if (current.editSent) return { visit: current, events: [] };
    return { visit: { ...current, editSent: true }, events: [{ path, kind: "edit" }] };
  }
  // A save for a file that isn't the visit's (should not happen): start a visit for it.
  return { visit: { path, startedAt: now, viewSent: false, editSent: true }, events: [{ path, kind: "edit" }] };
}
