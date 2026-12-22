import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { fileTypeLabel } from "../../lib/file-icons.js";
import type { UsageEntry } from "../../lib/frecency.js";
import type { Range } from "../../lib/fuzzy.js";
import { GIT_STATE_LABEL } from "../../lib/git-rules.js";
import {
  type FileItem,
  type PaletteCommandId,
  type PaletteItem,
  type PaletteMode,
  type PaletteSection,
  flatItems,
  flattenFiles,
  itemKey,
  paletteKey,
  paletteSections,
  parseQuery,
  relativeTime,
} from "../../lib/palette-model.js";
import { formatKeys, isMacPlatform } from "../../lib/shortcuts.js";
import type { GitStatus, VaultFile } from "../../lib/types.js";
import { vaultFilenameDisplay } from "../../lib/vault-filename.js";
import { useAppStore } from "../../store/index.js";
import { FileIcon } from "../doc/FileIcon.js";
import { GitStatusDot } from "../doc/GitStatusDot.js";
import { currentPlatform } from "./ShortcutsOverlay.js";
import { runAppCommand } from "./useAppShortcuts.js";
import type { ViaState } from "./useUsageTracking.js";

/**
 * The search palette (docs/features/2026-12-22-search-palette-and-usage-ranking.md):
 * Ctrl/⌘+K for files and commands, Ctrl/⌘+P for files only, ">" for commands.
 * The model is lib/palette-model.ts; this draws it and runs what is picked.
 */
export function SearchPalette() {
  const open = useAppStore((s) => s.paletteOpen);
  const mode = useAppStore((s) => s.paletteMode);
  if (!open) return null;
  // Switching mode while open (Ctrl+K → Ctrl+P) starts a fresh query.
  return <SearchPaletteDialog key={mode} mode={mode} />;
}

export const PALETTE_INPUT_ID = "search-palette-input";
const LISTBOX_ID = "search-palette-results";
const optionId = (i: number) => `search-palette-option-${i}`;
const PREVIEW_DEBOUNCE_MS = 150;
const PREVIEW_LINES = 12;

const dirname = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

// ── Preview cache: debounced, keyed by path and mtime, latest 30 ─────────────

const PREVIEW_CACHE_SIZE = 30;
const previewCache = new Map<string, VaultFile>();

function cachePreview(key: string, file: VaultFile) {
  previewCache.delete(key);
  previewCache.set(key, file);
  while (previewCache.size > PREVIEW_CACHE_SIZE) previewCache.delete(previewCache.keys().next().value!);
}

/** Exposed for tests. */
export function clearPreviewCache() {
  previewCache.clear();
}

function usePreview(item: FileItem | null): { file: VaultFile | null; error: boolean } {
  const path = item?.file.path ?? null;
  const key = item ? `${item.file.path}@${item.file.mtimeMs ?? ""}` : null;
  const [state, setState] = useState<{ key: string | null; file: VaultFile | null; error: boolean }>(() => ({
    key,
    file: key ? (previewCache.get(key) ?? null) : null,
    error: false,
  }));

  useEffect(() => {
    if (!key || !path) return;
    const cached = previewCache.get(key);
    if (cached) {
      setState({ key, file: cached, error: false });
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      api
        .getFile(path)
        .then((file) => {
          cachePreview(key, file);
          if (live) setState({ key, file, error: false });
        })
        .catch(() => {
          if (live) setState({ key, file: null, error: true });
        });
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [key, path]);

  // A stale answer for another row is never shown.
  return state.key === key ? { file: state.file, error: state.error } : { file: null, error: false };
}

// ── Pieces ──────────────────────────────────────────────────────────────────

function Highlighted({ text, ranges }: { text: string; ranges: readonly Range[] }) {
  if (!ranges.length) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([start, end], i) => {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(
      <mark key={i} className="bg-transparent font-semibold text-accent">
        {text.slice(start, end)}
      </mark>,
    );
    at = end;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/** Path ranges moved onto one part of the path that starts at `offset`. */
function shiftRanges(ranges: readonly Range[], offset: number, length: number): Range[] {
  return ranges
    .map(([s, e]): Range => [Math.max(0, s - offset), Math.min(length, e - offset)])
    .filter(([s, e]) => e > s);
}

function FileRow({ item, status }: { item: FileItem; status: GitStatus | undefined }) {
  const { file, match } = item;
  const display = vaultFilenameDisplay(file.name);
  const nameOffset = file.path.length - file.name.length;
  const nameRanges = [...(match?.nameRanges ?? []), ...shiftRanges(match?.pathRanges ?? [], nameOffset, file.name.length)];
  const subOffset = file.top ? file.top.length + 1 : 0;
  const subRanges = shiftRanges(match?.pathRanges ?? [], subOffset, file.sub.length);
  return (
    <>
      <FileIcon name={file.name} />
      {display.stamp && (
        <span className="shrink-0 font-mono text-[11px] text-gray-500">
          <Highlighted text={display.stamp} ranges={display.stampRanges(nameRanges)} />
        </span>
      )}
      <span className="min-w-0 truncate text-gray-200">
        <Highlighted text={display.title} ranges={display.titleRanges(nameRanges)} />
      </span>
      {file.sub && (
        <span className="min-w-0 shrink truncate text-xs text-gray-600">
          <Highlighted text={file.sub} ranges={subRanges} />
        </span>
      )}
      <span className="ml-auto flex shrink-0 items-center gap-2 pl-2">
        {item.hint && <span className="text-xs tabular-nums text-gray-500">{item.hint}</span>}
        {status && status !== "clean" && <GitStatusDot status={status} />}
      </span>
    </>
  );
}

function Sparkline({ weeks }: { weeks: readonly number[] }) {
  const max = Math.max(1, ...weeks);
  return (
    <svg className="h-4 w-16" viewBox="0 0 50 16" aria-hidden="true" data-testid="sparkline">
      {weeks.map((n, i) => {
        const h = n === 0 ? 1 : 2 + (n / max) * 14;
        return <rect key={i} x={i * 10 + 1} y={16 - h} width={8} height={h} rx={1} className={n ? "fill-accent" : "fill-gray-700"} />;
      })}
    </svg>
  );
}

function firstLines(body: string): string {
  return body.replace(/^\s+/, "").split(/\r?\n/).slice(0, PREVIEW_LINES).join("\n");
}

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string" && value) return [value];
  return [];
}

function PreviewPane({ item, usage, status, now }: { item: FileItem; usage: UsageEntry | undefined; status: GitStatus | undefined; now: number }) {
  const { file: loaded, error } = usePreview(item);
  const { file } = item;
  const tags = asList(loaded?.frontmatter["tags"]);
  const docStatus = typeof loaded?.frontmatter["status"] === "string" ? (loaded.frontmatter["status"] as string) : null;
  const gitState = loaded?.gitStatus ?? status;
  return (
    <aside aria-label="Preview" className="hidden w-80 shrink-0 flex-col gap-3 overflow-hidden border-l border-line px-4 py-3 text-xs text-gray-400 md:flex">
      <div className="flex items-center gap-2 text-gray-300">
        <FileIcon name={file.name} />
        <span>{fileTypeLabel(file.name)}</span>
        {docStatus && <span className="rounded border border-line px-1.5 py-0.5 text-[11px] text-gray-300">{docStatus}</span>}
      </div>
      {tags.length > 0 && (
        <ul aria-label="Tags" className="flex flex-wrap gap-1">
          {tags.map((t) => (
            <li key={t} className="rounded bg-gray-850 px-1.5 py-0.5 text-[11px] text-gray-300">
              {t}
            </li>
          ))}
        </ul>
      )}
      <div className="break-all font-mono text-[11px] text-gray-500">{file.path}</div>
      <dl className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <dt>Opened {usage?.count30d ?? 0}× in 30 days</dt>
          <dd>
            <Sparkline weeks={usage?.weeks ?? [0, 0, 0, 0, 0]} />
          </dd>
        </div>
        {file.mtimeMs !== undefined && (
          <div className="flex justify-between gap-2">
            <dt>Last edited</dt>
            <dd className="text-gray-300">{relativeTime(file.mtimeMs, now, { ago: true })}</dd>
          </div>
        )}
        {gitState && (
          <div className="flex justify-between gap-2">
            <dt>Git</dt>
            <dd className="flex items-center gap-1.5 text-gray-300">
              <GitStatusDot status={gitState} />
              {GIT_STATE_LABEL[gitState]}
            </dd>
          </div>
        )}
      </dl>
      <pre
        data-testid="preview-text"
        className="min-h-0 flex-1 overflow-hidden whitespace-pre-wrap break-words border-t border-line pt-2 font-mono text-[11px] leading-relaxed text-gray-400"
      >
        {loaded ? firstLines(loaded.body) : error ? "Preview unavailable." : "…"}
      </pre>
    </aside>
  );
}

// ── The dialog ──────────────────────────────────────────────────────────────

type FileAction = "open" | "editor" | "reveal" | "copy" | "reset";

const ACTION_LABEL: Record<FileAction, string> = {
  open: "Open",
  editor: "Open in Editor",
  reveal: "Reveal in file browser",
  copy: "Copy path",
  reset: "Reset ranking for this file",
};

export function SearchPaletteDialog({ mode }: { mode: PaletteMode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const currentPath = params.get("path");
  const search = currentPath ? `?path=${encodeURIComponent(currentPath)}` : "";
  const mac = isMacPlatform(currentPlatform());

  const tree = useAppStore((s) => s.browserTree);
  const scan = useAppStore((s) => s.browserScan);
  const usage = useAppStore((s) => s.usage);
  const statusByPath = useAppStore((s) => s.statusByPath);
  const close = useAppStore((s) => s.closePalette);

  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [actions, setActions] = useState<{ index: number } | null>(null);
  const [now] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const store = useAppStore.getState();
    void store.loadBrowser();
    void store.loadUsage();
  }, []);

  // Focus moves into the input and goes back where it was when the palette closes.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => {
      if (previous?.isConnected && !document.getElementById("file-browser")?.contains(document.activeElement)) previous.focus();
    };
  }, []);

  const files = useMemo(() => (tree ? flattenFiles(tree) : []), [tree]);
  const sections = useMemo(
    () => paletteSections(query, mode, { files, usage, scan, now, hasFile: currentPath !== null }),
    [query, mode, files, usage, scan, now, currentPath],
  );
  const items = useMemo(() => flatItems(sections), [sections]);
  const selected: PaletteItem | undefined = items[Math.min(index, items.length - 1)];
  const selectedFile = selected?.kind === "file" ? selected : null;
  const fileActions: FileAction[] = selectedFile
    ? ["open", "editor", "reveal", "copy", ...(usage[selectedFile.file.path] ? (["reset"] as const) : [])]
    : [];

  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    document.getElementById(optionId(index))?.scrollIntoView?.({ block: "nearest" });
  }, [index]);

  const statusOf = useCallback(
    (path: string): GitStatus | undefined => statusByPath[path] ?? (scan ? (scan[path] ?? "clean") : undefined),
    [statusByPath, scan],
  );

  const openFile = useCallback(
    (path: string, target: "current" | "editor" | "reveal") => {
      const store = useAppStore.getState();
      close();
      if (target === "reveal") {
        store.openBrowserAt(dirname(path));
        store.requestBrowserFocus();
        return;
      }
      const page = target === "editor" ? "/editor" : pathname === "/editor" || pathname === "/diff" ? pathname : "/view";
      const state: ViaState = { via: "palette" };
      navigate(`${page}?path=${encodeURIComponent(path)}`, { state });
    },
    [close, navigate, pathname],
  );

  const runCommand = useCallback(
    (id: PaletteCommandId) => {
      const store = useAppStore.getState();
      close();
      switch (id) {
        case "refresh":
          void store.loadBrowser({ force: true });
          void store.loadUsage({ force: true });
          if (currentPath) void store.refreshStatus(currentPath).catch(() => undefined);
          return;
        case "resetAllRankings":
          void store.resetUsage();
          return;
        case "revealInBrowser":
          if (currentPath) {
            store.openBrowserAt(dirname(currentPath));
            store.requestBrowserFocus();
          }
          return;
        default:
          runAppCommand(id, navigate, search);
      }
    },
    [close, currentPath, navigate, search],
  );

  const runItem = useCallback(
    (item: PaletteItem | undefined, target: "current" | "editor" | "reveal") => {
      if (!item) return;
      if (item.kind === "file") openFile(item.file.path, target);
      else runCommand(item.command.id);
    },
    [openFile, runCommand],
  );

  const runAction = (action: FileAction) => {
    if (!selectedFile) return;
    const { path } = selectedFile.file;
    setActions(null);
    switch (action) {
      case "open":
        return openFile(path, "current");
      case "editor":
        return openFile(path, "editor");
      case "reveal":
        return openFile(path, "reveal");
      case "copy":
        void navigator.clipboard?.writeText(path).catch(() => undefined);
        return close();
      case "reset":
        void useAppStore.getState().resetUsage(path);
        return;
    }
  };

  // Escape and Mod+K first, on window in the capture phase: the actions menu,
  // then the palette, close before the browser panel or the breadcrumb menu
  // sees the key (they skip prevented events). Mod+K here never reaches the
  // app-wide listener, so it opens the actions instead of closing the palette.
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const hasFileRef = useRef(false);
  hasFileRef.current = selectedFile !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = mac ? e.metaKey : e.ctrlKey;
      if (e.key === "Escape") {
        e.preventDefault();
        if (actionsRef.current) setActions(null);
        else close();
      } else if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (actionsRef.current) setActions(null);
        else if (hasFileRef.current) setActions({ index: 0 });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [close, mac]);

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (actions) {
      const n = fileActions.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActions({ index: (actions.index + step + n) % n });
      } else if (e.key === "Enter") {
        e.preventDefault();
        const action = fileActions[actions.index];
        if (action) runAction(action);
      }
      return;
    }
    const action = paletteKey(e, { index, count: items.length }, mac);
    if (!action) return;
    if (action.type === "move") {
      e.preventDefault();
      setIndex(action.index);
    } else if (action.type === "open") {
      e.preventDefault();
      runItem(selected, action.target);
    }
  };

  const commandsOnly = parseQuery(query).kind === "commands";
  const placeholder = mode === "files" ? "Open a file by name" : "Search files, or type > for commands";
  let flatIndex = -1;

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- backdrop click; Escape is the keyboard route
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === "files" ? "Open file" : "Search"}
        className="flex max-h-[70vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-line bg-bg-app shadow-2xl"
      >
        <div className="relative border-b border-line">
          <input
            ref={inputRef}
            id={PALETTE_INPUT_ID}
            role="combobox"
            aria-expanded="true"
            aria-controls={LISTBOX_ID}
            aria-activedescendant={items.length ? optionId(Math.min(index, items.length - 1)) : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            value={query}
            placeholder={placeholder}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKey}
            className="w-full bg-transparent px-4 py-3 text-sm text-gray-200 placeholder:text-gray-600 focus:outline-none"
          />
        </div>

        <div className="flex min-h-0 flex-1">
          <ul id={LISTBOX_ID} role="listbox" aria-label="Results" className="min-h-0 min-w-0 flex-1 overflow-y-auto py-1">
            {!tree && !commandsOnly && <li className="px-4 py-2 text-sm text-gray-500">Loading files…</li>}
            {tree && items.length === 0 && (
              <li className="px-4 py-2 text-sm text-gray-500">{query.trim() ? "No matches" : "Files you open appear here."}</li>
            )}
            {sections.map((section: PaletteSection) => (
              <li key={section.id} role="presentation" className={section.dimmed ? "opacity-60" : ""}>
                <div
                  id={`palette-group-${section.id}`}
                  className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500"
                >
                  {section.label}
                </div>
                <ul role="group" aria-labelledby={`palette-group-${section.id}`}>
                  {section.items.map((item) => {
                    flatIndex += 1;
                    const i = flatIndex;
                    const active = i === Math.min(index, items.length - 1);
                    return (
                      // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the input owns the keyboard (aria-activedescendant)
                      <li
                        key={itemKey(section.id, item)}
                        id={optionId(i)}
                        role="option"
                        aria-selected={active}
                        onMouseMove={() => {
                          if (!active) setIndex(i);
                        }}
                        onClick={() => runItem(item, "current")}
                        className={`flex cursor-pointer items-center gap-2 px-4 py-1.5 text-sm ${active ? "bg-select" : ""}`}
                      >
                        {item.kind === "file" ? (
                          <FileRow item={item} status={statusOf(item.file.path)} />
                        ) : (
                          <>
                            <span className="w-4 shrink-0 text-center text-gray-500" aria-hidden="true">
                              ›
                            </span>
                            <span className="min-w-0 truncate text-gray-200">
                              <Highlighted text={item.command.title} ranges={item.ranges ?? []} />
                            </span>
                            {item.command.keys && (
                              <span className="ml-auto flex shrink-0 gap-0.5 pl-2">
                                {formatKeys(item.command.keys, mac).map((label) => (
                                  <kbd key={label} className="rounded border border-line bg-gray-850 px-1 font-mono text-[11px] text-gray-300">
                                    {label}
                                  </kbd>
                                ))}
                              </span>
                            )}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>

          {selectedFile && (
            <PreviewPane
              item={selectedFile}
              usage={usage[selectedFile.file.path]}
              status={statusOf(selectedFile.file.path)}
              now={now}
            />
          )}
        </div>

        {actions && selectedFile && (
          <div className="border-t border-line bg-bg-titlebar">
            <ul role="menu" aria-label="Actions" className="py-1">
              {fileActions.map((action, i) => (
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the input owns the keyboard
                <li
                  key={action}
                  role="menuitem"
                  aria-current={i === actions.index ? "true" : undefined}
                  onClick={() => runAction(action)}
                  onMouseMove={() => setActions({ index: i })}
                  className={`cursor-pointer px-4 py-1 text-sm ${i === actions.index ? "bg-select text-gray-100" : "text-gray-300"}`}
                >
                  {ACTION_LABEL[action]}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-4 py-1.5 text-[11px] text-gray-500">
          <span>↑↓ move</span>
          <span>↵ open</span>
          <span>{mac ? "⌘↵" : "Ctrl+↵"} editor</span>
          <span>⇧↵ reveal</span>
          <span>{mac ? "⌘K" : "Ctrl+K"} actions</span>
          <span>&gt; commands</span>
        </div>
      </div>
    </div>
  );
}
