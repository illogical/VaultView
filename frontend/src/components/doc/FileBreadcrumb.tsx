import { useEffect, useRef, useState } from "react";

interface Props {
  segments: string[];
  /** Goes to the folder at this depth (0 is the vault root). */
  onNavigate: (depth: number) => void;
}

/** More levels than this collapse the middle into "…" (first level, …, last two). */
const MAX_SHOWN = 4;

function Chevron() {
  return (
    <svg className="h-3 w-3 shrink-0 text-gray-600" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M4.5 2.5 8 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const CRUMB = "min-w-0 max-w-[16rem] truncate rounded px-1 py-0.5";

/**
 * The browser's breadcrumb row: one line, chevron separators, the current
 * folder in primary text. A deep path collapses its middle into "…", which
 * opens a menu of the hidden levels.
 */
export function FileBreadcrumb({ segments, onNavigate }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLSpanElement>(null);
  const collapse = segments.length > MAX_SHOWN;
  const hiddenDepths = collapse ? segments.slice(1, -2).map((_, i) => i + 2) : [];
  const shownDepths = collapse
    ? [1, segments.length - 1, segments.length]
    : segments.map((_, i) => i + 1);

  useEffect(() => setMenuOpen(false), [segments.length]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Closes the menu, not the whole browser panel. Capture phase: the panel's
      // listener was added first, so in the bubble phase it would run first.
      if (e.defaultPrevented) return; // the shortcuts overlay took it
      e.preventDefault();
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [menuOpen]);

  const crumb = (depth: number) => {
    const current = depth === segments.length;
    return (
      <button
        type="button"
        onClick={() => onNavigate(depth)}
        title={depth === 0 ? "AgentVault" : segments.slice(0, depth).join("/")}
        aria-current={current ? "location" : undefined}
        className={`${CRUMB} ${current ? "text-gray-200" : "text-gray-400 hover:bg-gray-850 hover:text-link"}`}
      >
        {depth === 0 ? "AgentVault" : segments[depth - 1]}
      </button>
    );
  };

  return (
    <nav aria-label="Folder" className="flex min-w-0 items-center gap-0.5 whitespace-nowrap border-b border-line px-2 py-1.5 text-sm">
      {crumb(0)}
      {shownDepths.map((depth, i) => (
        <span key={depth} className="flex min-w-0 items-center gap-0.5">
          <Chevron />
          {crumb(depth)}
          {collapse && i === 0 && (
            <>
              <Chevron />
              <span ref={menuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  aria-expanded={menuOpen}
                  aria-label={`${hiddenDepths.length} more folders`}
                  className="rounded px-1.5 py-0.5 text-gray-400 hover:bg-gray-850 hover:text-link"
                >
                  …
                </button>
                {menuOpen && (
                  <ul className="animate-row-in absolute left-0 top-full z-30 mt-1 min-w-[12rem] max-w-[24rem] rounded border border-line bg-bg-titlebar py-1 shadow-lg shadow-black/40">
                    {hiddenDepths.map((d) => (
                      <li key={d}>
                        <button
                          type="button"
                          onClick={() => onNavigate(d)}
                          title={segments.slice(0, d).join("/")}
                          className="block w-full truncate px-3 py-1 text-left text-gray-300 hover:bg-gray-850 hover:text-link"
                          style={{ paddingLeft: `${0.75 + (d - 2) * 0.5}rem` }}
                        >
                          {segments[d - 1]}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </span>
            </>
          )}
        </span>
      ))}
    </nav>
  );
}
