import { useEffect, useRef } from "react";
import { formatKeys, groupShortcuts, isMacPlatform } from "../../lib/shortcuts.js";
import { useAppStore } from "../../store/index.js";

/** The platform string `isMacPlatform` reads, newest API first. */
export function currentPlatform(): string | undefined {
  const nav = globalThis.navigator as (Navigator & { userAgentData?: { platform?: string } }) | undefined;
  return nav?.userAgentData?.platform || nav?.platform;
}

/** The "?" overlay: every shortcut from lib/shortcuts.ts, by group. Open state is in the store. */
export function ShortcutsOverlay() {
  const open = useAppStore((s) => s.shortcutsOpen);
  const setOpen = useAppStore((s) => s.setShortcutsOpen);
  if (!open) return null;
  return <ShortcutsOverlayView mac={isMacPlatform(currentPlatform())} onClose={() => setOpen(false)} />;
}

interface ViewProps {
  mac: boolean;
  onClose: () => void;
}

export function ShortcutsOverlayView({ mac, onClose }: ViewProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  // Focus moves into the dialog and goes back where it was when it closes.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  // Escape closes the overlay only: capture on window runs before the browser
  // panel's and the breadcrumb menu's listeners, which skip prevented events.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- backdrop click; Escape and the Close button are the keyboard routes
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        className="max-h-full w-full max-w-2xl overflow-y-auto rounded-lg border border-line bg-bg-app shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="shortcuts-title" className="text-sm font-semibold text-gray-200">
            Keyboard shortcuts
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="focus-ring rounded px-2 py-0.5 text-xs text-gray-400 hover:bg-gray-850 hover:text-gray-200"
          >
            Close
          </button>
        </div>
        <div className="grid gap-x-8 gap-y-5 px-5 py-4 sm:grid-cols-2">
          {groupShortcuts().map(([group, shortcuts]) => (
            <section key={group} aria-label={group}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{group}</h3>
              <dl className="space-y-1.5">
                {shortcuts.map((s) => (
                  <div key={s.id} className="flex items-baseline justify-between gap-4 text-sm">
                    <dt className="text-gray-300">{s.description}</dt>
                    <dd className="flex shrink-0 items-center gap-1">
                      {s.keys.map((combo, i) => (
                        <span key={i} className="flex items-center gap-0.5">
                          {i > 0 && <span className="px-0.5 text-xs text-gray-600">/</span>}
                          {formatKeys(combo, mac).map((label) => (
                            <kbd
                              key={label}
                              className="min-w-[1.5rem] rounded border border-line bg-gray-850 px-1.5 py-0.5 text-center font-mono text-xs text-gray-200"
                            >
                              {label}
                            </kbd>
                          ))}
                        </span>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
