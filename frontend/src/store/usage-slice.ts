import type { StateCreator } from "zustand";
import { api } from "../lib/api.js";
import { type UsageEntry, applyEvent } from "../lib/frecency.js";
import { type IntentStep, type Visit, onSave, onTick, onVisit } from "../lib/usage-intent.js";
import type { AppState, UsageSlice } from "./types.js";

/**
 * The search palette's state and the usage that ranks it
 * (docs/features/2026-12-22-search-palette-and-usage-ranking.md). Events are
 * sent and forgotten: a failed POST only loses one count.
 */

export const USAGE_REFRESH_MS = 60_000;

export const createUsageSlice: StateCreator<AppState, [], [], UsageSlice> = (set, get) => {
  let visit: Visit | null = null;
  let inFlight: Promise<void> | null = null;

  const apply = (step: IntentStep) => {
    visit = step.visit;
    for (const event of step.events) get().recordUsage(event.path, event.kind);
  };

  return {
    usage: {},
    usageFetchedAt: null,
    usageUnavailable: false,
    paletteOpen: false,
    paletteMode: "all",

    togglePalette: (mode) => {
      const { paletteOpen, paletteMode } = get();
      if (paletteOpen && paletteMode === mode) set({ paletteOpen: false });
      else set({ paletteOpen: true, paletteMode: mode });
    },
    closePalette: () => set({ paletteOpen: false }),

    loadUsage: (options = {}) => {
      if (inFlight) return inFlight;
      const last = get().usageFetchedAt;
      if (!options.force && last !== null && Date.now() - last < USAGE_REFRESH_MS) return Promise.resolve();
      inFlight = api
        .getUsage()
        .then(({ now, files }) => {
          const usage: Record<string, UsageEntry> = {};
          for (const f of files) usage[f.path] = { ...f, scoreAt: now };
          set({ usage, usageFetchedAt: Date.now(), usageUnavailable: false });
        })
        .catch(() => set({ usageFetchedAt: Date.now(), usageUnavailable: true }))
        .finally(() => {
          inFlight = null;
        });
      return inFlight;
    },

    recordUsage: (path, kind) => {
      const now = Date.now();
      set((s) => ({ usage: { ...s.usage, [path]: applyEvent(s.usage[path], path, kind, now) } }));
      api.recordUsage(path, kind).catch(() => undefined);
    },

    resetUsage: async (path) => {
      set((s) => {
        if (path === undefined) return { usage: {} };
        const { [path]: _gone, ...rest } = s.usage;
        return { usage: rest };
      });
      await api.resetUsage(path).catch(() => undefined);
    },

    noteVisit: (path, via) => apply(onVisit(visit, path, via, Date.now())),
    noteTick: () => apply(onTick(visit, Date.now())),
    noteSaved: (path) => apply(onSave(visit, path, Date.now())),
  };
};
