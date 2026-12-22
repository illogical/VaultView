import type { MouseEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { GIT_STATE_LABEL, diffModesFor } from "../../lib/git-rules.js";
import { useAppStore } from "../../store/index.js";
import { GitStatusDot } from "../doc/GitStatusDot.js";
import { isMacPlatform } from "../../lib/shortcuts.js";
import { currentPlatform } from "./ShortcutsOverlay.js";

const CRUMB = "rounded px-1 hover:bg-gray-850 hover:text-link";

/**
 * The strip under every page (DevPlanner's bottom bar): the open file's path
 * as a breadcrumb, a chevron that slides the file browser up or down, and the
 * file's git state with a shortcut to its diff. Clicking an empty part of the
 * bar also toggles the browser; a folder in the breadcrumb opens it there.
 */
export function BottomBar({ path }: { path: string | null }) {
  const open = useAppStore((s) => s.browserOpen);
  const toggleBrowser = useAppStore((s) => s.toggleBrowser);
  const openBrowserAt = useAppStore((s) => s.openBrowserAt);
  const toggleShortcuts = useAppStore((s) => s.toggleShortcuts);
  const togglePalette = useAppStore((s) => s.togglePalette);
  const searchKey = isMacPlatform(currentPlatform()) ? "⌘K" : "Ctrl+K";
  const state = useAppStore((s) => (path ? s.statusByPath[path] : undefined));
  const { pathname } = useLocation();

  const segments = path ? path.split("/") : [];
  const folders = segments.slice(0, -1);
  const filename = segments.at(-1);
  const showDiffLink = path && state !== undefined && diffModesFor(state).length > 0 && pathname !== "/diff";

  const onBarClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    toggleBrowser();
  };

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- convenience target; the chevron is the keyboard control
    <div
      onClick={onBarClick}
      className="relative flex h-9 shrink-0 cursor-pointer items-center gap-3 border-t border-line bg-bg-titlebar px-3 text-xs text-gray-400"
    >
      {/* One line at any width: names break at hyphens otherwise. Folders truncate first, then the filename. */}
      <nav aria-label="Open file" className="z-10 flex min-w-0 items-center gap-0.5 overflow-hidden whitespace-nowrap font-mono">
        <button type="button" onClick={() => openBrowserAt("")} className={`${CRUMB} shrink-0`}>
          AgentVault
        </button>
        {folders.map((segment, i) => (
          <span key={`${segment}-${i}`} className="flex min-w-0 items-center gap-0.5">
            <span className="shrink-0 text-gray-600">/</span>
            <button
              type="button"
              onClick={() => openBrowserAt(folders.slice(0, i + 1).join("/"))}
              title={folders.slice(0, i + 1).join("/")}
              className={`${CRUMB} min-w-[1.5rem] truncate`}
            >
              {segment}
            </button>
          </span>
        ))}
        {path && filename && (
          <span className="flex min-w-0 shrink-[0.25] items-center gap-0.5">
            <span className="shrink-0 text-gray-600">/</span>
            <Link to={`/view?path=${encodeURIComponent(path)}`} title={path} className={`${CRUMB} truncate text-gray-200`}>
              {filename}
            </Link>
          </span>
        )}
      </nav>

      <button
        type="button"
        onClick={toggleBrowser}
        aria-expanded={open}
        aria-label={open ? "Hide file browser" : "Show file browser"}
        title={open ? "Hide file browser" : "Show file browser"}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded px-3 py-1 text-gray-500 hover:bg-gray-850 hover:text-gray-200"
      >
        <svg
          className={`h-4 w-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
        </svg>
      </button>

      <div className="z-10 ml-auto flex shrink-0 items-center gap-3">
        {path && state !== undefined && (
          <>
            {showDiffLink && (
              <Link to={`/diff?path=${encodeURIComponent(path)}`} className="rounded px-2 py-0.5 text-link hover:bg-gray-850">
                Diff
              </Link>
            )}
            <span className="flex items-center gap-1.5">
              <GitStatusDot status={state} />
              {GIT_STATE_LABEL[state]}
            </span>
          </>
        )}
        <button
          type="button"
          onClick={() => togglePalette("all")}
          aria-label="Search files and commands"
          title={`Search files and commands (${searchKey})`}
          className="focus-ring flex items-center gap-1.5 rounded px-1.5 py-0.5 text-gray-500 hover:bg-gray-850 hover:text-gray-200"
        >
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path strokeLinecap="round" d="m20 20-3.5-3.5" />
          </svg>
          <kbd className="font-mono text-[11px]">{searchKey}</kbd>
        </button>
        <button
          type="button"
          onClick={toggleShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          className="focus-ring h-5 w-5 rounded-full border border-gray-700 font-mono text-[11px] leading-none text-gray-500 hover:border-gray-500 hover:text-gray-200"
        >
          ?
        </button>
      </div>
    </div>
  );
}
