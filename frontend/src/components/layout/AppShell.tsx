import { useEffect } from "react";
import { NavLink, Outlet, useBlocker, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { FileBrowserPanel } from "../doc/FileBrowserPanel.js";
import { BottomBar } from "./BottomBar.js";
import { SearchPalette } from "./SearchPalette.js";
import { ShortcutsOverlay, currentPlatform } from "./ShortcutsOverlay.js";
import { useAppShortcuts } from "./useAppShortcuts.js";
import { useUsageTracking } from "./useUsageTracking.js";
import { isMacPlatform } from "../../lib/shortcuts.js";
import { RecentFilesSidebar } from "../doc/RecentFilesSidebar.js";
import { selectIsDirty, useAppStore } from "../../store/index.js";

const TAB = "rounded px-3 py-1 text-sm";

/**
 * The frame around every page: the top nav (View · Editor · Diff), the
 * recent-files sidebar, the page outlet, and at the bottom the resizable file
 * browser panel over the bottom bar (DevPlanner's layout). It also
 * owns the unsaved-changes guard, so leaving the editor with edits asks first
 * from any route.
 */
export function AppShell() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const path = params.get("path");
  const search = path ? `?path=${encodeURIComponent(path)}` : "";

  const dirty = useAppStore(selectIsDirty);
  const revertDraft = useAppStore((s) => s.revertDraft);
  const browserOpen = useAppStore((s) => s.browserOpen);
  const toggleBrowser = useAppStore((s) => s.toggleBrowser);
  const recentOpen = useAppStore((s) => s.recentOpen);
  const toggleRecent = useAppStore((s) => s.toggleRecent);

  useAppShortcuts(search);
  useUsageTracking(path);
  const mac = isMacPlatform(currentPlatform());
  const alt = mac ? "⌥" : "Alt+";

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search),
  );

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm("You have unsaved changes. Leave this page and discard them?")) {
      revertDraft();
      blocker.proceed();
    } else {
      blocker.reset();
    }
  }, [blocker, revertDraft]);

  // Closing or reloading the tab also asks, since the browser's own prompt is the only option there.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return (
    <div className="flex h-screen flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-bg-titlebar px-4 py-2">
        <span className="text-lg font-semibold text-accent">VaultView</span>
        <nav aria-label="Document views" className="flex items-center gap-1">
          <NavLink to={`/view${search}`} title={`View (${alt}1)`} className={({ isActive }) => `${TAB} ${isActive ? "bg-select text-accent" : "text-gray-400 hover:text-gray-200"}`}>
            View
          </NavLink>
          <NavLink to={`/editor${search}`} title={`Editor (${alt}2)`} className={({ isActive }) => `${TAB} ${isActive ? "bg-select text-accent" : "text-gray-400 hover:text-gray-200"}`}>
            Editor
          </NavLink>
          <NavLink to={`/diff${search}`} title={`Diff (${alt}3)`} className={({ isActive }) => `${TAB} ${isActive ? "bg-select text-accent" : "text-gray-400 hover:text-gray-200"}`}>
            Diff
          </NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={toggleRecent}
            aria-pressed={recentOpen}
            className="rounded bg-gray-850 px-3 py-1 text-sm hover:bg-gray-750"
          >
            {recentOpen ? "Hide recent" : "Show recent"}
          </button>
          <button
            type="button"
            onClick={toggleBrowser}
            aria-pressed={browserOpen}
            title={`File browser (${mac ? "⌘B" : "Ctrl+B"})`}
            className="rounded bg-gray-850 px-3 py-1 text-sm hover:bg-gray-750"
          >
            {browserOpen ? "Hide files" : "Files"}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {recentOpen && <RecentFilesSidebar />}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-bg-editor">
          <Outlet />
        </main>
      </div>

      {/* Picking a file keeps the current page type (view, editor or diff) and leaves the panel open. */}
      <FileBrowserPanel
        currentPath={path}
        onOpenFile={(filePath) => {
          const page = pathname === "/editor" || pathname === "/diff" ? pathname : "/view";
          navigate(`${page}?path=${encodeURIComponent(filePath)}`);
        }}
      />
      <BottomBar path={path} />
      <ShortcutsOverlay />
      <SearchPalette />
    </div>
  );
}
