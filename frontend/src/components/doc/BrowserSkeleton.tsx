// Bar widths vary so the placeholder reads as a list of names, not a grid.
const FOLDER_BARS = [72, 58, 64, 80, 52, 68, 60, 76];
const FILE_BARS = [62, 78, 54, 70, 66, 58, 74, 50, 68];

function Bar({ width, className = "" }: { width: number; className?: string }) {
  return <span className={`skeleton-bar block h-3 rounded ${className}`} style={{ width: `${width}%` }} />;
}

/**
 * Shown only on the very first load, before anything is cached: the shape of
 * the folder and file columns, with a slow shimmer (static under reduced motion).
 */
export function BrowserSkeleton() {
  return (
    <div className="flex min-h-0 flex-1" aria-busy="true">
      <span className="sr-only">Loading vault files</span>
      <div className="w-56 shrink-0 border-r border-line px-3 py-2" aria-hidden="true">
        <Bar width={45} className="mb-4 h-2.5 opacity-60" />
        <div className="space-y-3.5">
          {FOLDER_BARS.map((w, i) => (
            <Bar key={i} width={w} />
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1 px-3 py-2" aria-hidden="true">
        <Bar width={8} className="mb-4 h-2.5 opacity-60" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-x-6 gap-y-3.5">
          {FILE_BARS.map((w, i) => (
            <span key={i} className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full border border-gray-700" />
              <Bar width={w} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
