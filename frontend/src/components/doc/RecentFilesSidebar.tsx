import { Link, useSearchParams } from "react-router-dom";
import { useAppStore } from "../../store/index.js";
import { basename } from "../../lib/git-rules.js";
import { GitStatusDot } from "./GitStatusDot.js";

/** The files opened most recently, newest first. Each entry shows its last known git state. */
export function RecentFilesSidebar() {
  const recent = useAppStore((s) => s.recent);
  const statusByPath = useAppStore((s) => s.statusByPath);
  const [params] = useSearchParams();
  const current = params.get("path");

  return (
    <aside aria-label="Recent files" className="flex w-56 shrink-0 flex-col overflow-y-auto border-r border-line">
      <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Recent</div>
      <ul>
        {recent.map((path) => (
          <li key={path}>
            <Link
              to={`/view?path=${encodeURIComponent(path)}`}
              state={{ via: "recent" }}
              title={path}
              aria-current={path === current ? "page" : undefined}
              className={`flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-850 ${path === current ? "bg-select text-accent" : ""}`}
            >
              {statusByPath[path] !== undefined && <GitStatusDot status={statusByPath[path]} />}
              <span className="truncate">{basename(path)}</span>
            </Link>
          </li>
        ))}
        {recent.length === 0 && <li className="px-3 py-1.5 text-sm text-gray-600">Files you open appear here.</li>}
      </ul>
    </aside>
  );
}
