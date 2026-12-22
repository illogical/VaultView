import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { type CommandId, isMacPlatform, isTypingTarget, matchShortcut } from "../../lib/shortcuts.js";
import { useAppStore } from "../../store/index.js";
import { FILE_BROWSER_ID } from "../doc/FileBrowserPanel.js";
import { currentPlatform } from "./ShortcutsOverlay.js";

/**
 * The app-wide shortcuts from lib/shortcuts.ts, on one window listener
 * (docs/features/2026-12-22-keyboard-shortcuts.md). `search` is the current
 * `?path=` query, kept when switching between View, Editor and Diff.
 */
export function useAppShortcuts(search: string): void {
  const navigate = useNavigate();

  useEffect(() => {
    const mac = isMacPlatform(currentPlatform());
    const run = (command: CommandId) => {
      const store = useAppStore.getState();
      switch (command) {
        case "toggleBrowser": {
          // Closed: open and focus. Open, focus elsewhere: focus. Open, focus inside: close.
          const inside = document.getElementById(FILE_BROWSER_ID)?.contains(document.activeElement) ?? false;
          if (store.browserOpen && inside) store.setBrowserOpen(false);
          else store.requestBrowserFocus();
          return;
        }
        case "goView":
          return navigate(`/view${search}`);
        case "goEditor":
          return navigate(`/editor${search}`);
        case "goDiff":
          return navigate(`/diff${search}`);
        case "toggleShortcuts":
          return store.toggleShortcuts();
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const command = matchShortcut(e, { typing: isTypingTarget(e.target as Element | null), mac });
      if (!command) return;
      e.preventDefault();
      run(command);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, search]);
}
