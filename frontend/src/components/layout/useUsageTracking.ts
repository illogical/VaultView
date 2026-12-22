import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import type { Via } from "../../lib/usage-intent.js";
import { useAppStore } from "../../store/index.js";

/** Navigation state that marks an open made with intent: `navigate(url, { state: { via: "palette" } })`. */
export interface ViaState {
  via?: Via;
}

/**
 * Feeds the open file to the usage rules (lib/usage-intent.ts): a palette or
 * Recent open counts at once, anything else after 10 s on the file.
 */
export function useUsageTracking(path: string | null): void {
  const location = useLocation();
  const noteVisit = useAppStore((s) => s.noteVisit);
  const noteTick = useAppStore((s) => s.noteTick);
  const via = (location.state as ViaState | null)?.via;

  useEffect(() => {
    noteVisit(path, via === "palette" || via === "recent" ? via : "other");
    // location.key: opening the same file again from the palette is a new navigation.
  }, [path, via, location.key, noteVisit]);

  useEffect(() => {
    const id = window.setInterval(noteTick, 1000);
    return () => window.clearInterval(id);
  }, [noteTick]);
}
