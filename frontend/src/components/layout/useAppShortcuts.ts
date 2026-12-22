import { useEffect } from "react";
import { type NavigateFunction, useNavigate } from "react-router-dom";
import { type CommandId, isMacPlatform, isTypingTarget, matchShortcut } from "../../lib/shortcuts.js";
import { useAppStore } from "../../store/index.js";
import { FILE_BROWSER_ID } from "../doc/FileBrowserPanel.js";
import { currentPlatform } from "./ShortcutsOverlay.js";

/**
 * Runs one command of the SHORTCUTS table. Shared by the keyboard listener
 * below and the search palette's ">" commands. `search` is the current
 * `?path=` query, kept when switching between View, Editor and Diff.
 */
export function runAppCommand(command: CommandId, navigate: NavigateFunction, search: string): void {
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
      return void navigate(`/view${search}`);
    case "goEditor":
      return void navigate(`/editor${search}`);
    case "goDiff":
      return void navigate(`/diff${search}`);
    case "toggleShortcuts":
      return store.toggleShortcuts();
    case "openPalette":
      return store.togglePalette("all");
    case "quickOpen":
      return store.togglePalette("files");
  }
}

/**
 * The app-wide shortcuts from lib/shortcuts.ts, on one window listener
 * (docs/features/2026-12-22-keyboard-shortcuts.md).
 */
export function useAppShortcuts(search: string): void {
  const navigate = useNavigate();

  useEffect(() => {
    const mac = isMacPlatform(currentPlatform());
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const command = matchShortcut(e, { typing: isTypingTarget(e.target as Element | null), mac });
      if (!command) return;
      e.preventDefault();
      runAppCommand(command, navigate, search);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, search]);
}
