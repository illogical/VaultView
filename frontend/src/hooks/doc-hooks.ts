import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useAppStore } from "../store/index.js";
import { basename } from "../lib/git-rules.js";

/** The `path` query parameter, the one piece of state every document route shares. */
export function useRoutePath(): string | null {
  const [params] = useSearchParams();
  return params.get("path");
}

/** Loads the file whenever the path changes. */
export function useFileLoader(path: string | null): void {
  const loadFile = useAppStore((s) => s.loadFile);
  useEffect(() => {
    if (path) void loadFile(path);
  }, [path, loadFile]);
}

export const GIT_POLL_INTERVAL_MS = 30_000;

/**
 * Refreshes the open file's git state now, then every 30 s while the tab is
 * visible and no git action is running. It refreshes the status only, never
 * the editor buffer.
 */
export function useGitStatusPolling(path: string | null): void {
  const refreshStatus = useAppStore((s) => s.refreshStatus);
  useEffect(() => {
    if (!path) return;
    const tick = () => {
      if (document.visibilityState !== "visible" || useAppStore.getState().gitBusy) return;
      refreshStatus(path).catch(() => undefined);
    };
    tick();
    const id = setInterval(tick, GIT_POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [path, refreshStatus]);
}

/** The browser tab title: the open file's name, or VaultView. */
export function useDocumentTitle(path: string | null): void {
  useEffect(() => {
    document.title = path ? `${basename(path)} · VaultView` : "VaultView";
  }, [path]);
}
