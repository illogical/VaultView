import { useEffect } from "react";
import { NavLink, Outlet, useBlocker, useNavigate, useSearchParams } from "react-router-dom";
import { FileBrowserDrawer } from "../doc/FileBrowserDrawer.js";
import { RecentFilesSidebar } from "../doc/RecentFilesSidebar.js";
import { selectIsDirty, useAppStore } from "../../store/index.js";

const TAB = "rounded px-3 py-1 text-sm";

/**
 * The frame around every page: the top nav (View · Editor · Diff), the
 * recent-files sidebar, the slide-out browser, and the page outlet. It also
 * owns the unsaved-changes guard, so leaving the editor with edits asks first
 * from any route.
 */
export function AppShell() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const path = params.get("path");
  const search = path ? `?path=${encodeURIComponent(path)}` : "";

  const dirty = useAppStore(selectIsDirty);
  const revertDraft = useAppStore((s) => s.revertDraft);
  const browserOpen = useAppStore((s) => s.browserOpen);
  const setBrowserOpen = useAppStore((s) => s.setBrowserOpen);
  const recentOpen = useAppStore((s) => s.recentOpen);
  const toggleRecent = useAppStore((s) => s.toggleRecent);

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
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-750 px-4 py-2">
        <span className="text-lg font-semibold text-heading-h1">VaultView</span>
        <nav aria-label="Document views" className="flex items-center gap-1">
          <NavLink to={`/view${search}`} className={({ isActive }) => `${TAB} ${isActive ? "bg-gray-850 text-link" : "text-gray-400 hover:text-gray-200"}`}>
            View
          </NavLink>
          <NavLink to={`/editor${search}`} className={({ isActive }) => `${TAB} ${isActive ? "bg-gray-850 text-link" : "text-gray-400 hover:text-gray-200"}`}>
            Editor
          </NavLink>
          <NavLink to={`/diff${search}`} className={({ isActive }) => `${TAB} ${isActive ? "bg-gray-850 text-link" : "text-gray-400 hover:text-gray-200"}`}>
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
            onClick={() => setBrowserOpen(true)}
            className="rounded bg-gray-850 px-3 py-1 text-sm hover:bg-gray-750"
          >
            Browse
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {recentOpen && <RecentFilesSidebar />}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </main>
      </div>

      {browserOpen && (
        <FileBrowserDrawer
          onClose={() => setBrowserOpen(false)}
          onOpenFile={(filePath) => {
            setBrowserOpen(false);
            navigate(`/view?path=${encodeURIComponent(filePath)}`);
          }}
        />
      )}
    </div>
  );
}
