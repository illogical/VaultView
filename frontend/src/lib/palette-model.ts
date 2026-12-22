import { type FuzzyMatch, type Range, fuzzyMatch } from "./fuzzy.js";
import { type UsageEntry, DAY_MS, decay, rankOf } from "./frecency.js";
import { type CommandId, type KeyToken, SHORTCUTS } from "./shortcuts.js";
import type { GitStatus, TreeNode } from "./types.js";

/**
 * What the search palette shows, without React
 * (docs/features/2026-12-22-search-palette-and-usage-ranking.md).
 */

export interface PaletteFile {
  path: string;
  name: string;
  /** Top-level vault folder ("00-Inbox"), or "" for a file at the root. */
  top: string;
  /** The folders between the top-level folder and the file ("plans/handoffs"), or "". */
  sub: string;
  mtimeMs?: number;
}

export function flattenFiles(tree: readonly TreeNode[]): PaletteFile[] {
  const out: PaletteFile[] = [];
  const walk = (nodes: readonly TreeNode[]) => {
    for (const node of nodes) {
      if (node.type === "folder") {
        if (node.children) walk(node.children);
        continue;
      }
      const parts = node.path.split("/");
      const file: PaletteFile = {
        path: node.path,
        name: node.name,
        top: parts.length > 1 ? parts[0]! : "",
        sub: parts.slice(1, -1).join("/"),
      };
      if (node.mtimeMs !== undefined) file.mtimeMs = node.mtimeMs;
      out.push(file);
    }
  };
  walk(tree);
  return out;
}

export const MAX_RESULTS = 60;
export const SECTION_SIZE = 5;
export const ROOT_GROUP_LABEL = "Vault";

export function isArchiveFolder(top: string): boolean {
  return /^99[-_ ]?archive/i.test(top);
}

export interface FileItem {
  kind: "file";
  file: PaletteFile;
  match?: FuzzyMatch;
  /** Right-hand hint: "12×", "2m", "1d ago". */
  hint?: string;
}

export interface CommandItem {
  kind: "command";
  command: PaletteCommand;
  ranges?: Range[];
}

export type PaletteItem = FileItem | CommandItem;

export interface PaletteSection {
  id: string;
  label: string;
  /** 99-Archive: drawn dimmed, always last. */
  dimmed?: boolean;
  items: PaletteItem[];
}

export type UsageMap = Readonly<Record<string, UsageEntry>>;

/** Sort order inside the results: tier, then usage rank, then match score, then path. */
function compareResults(a: { tier: number; rank: number; score: number; path: string }, b: typeof a): number {
  return a.tier - b.tier || b.rank - a.rank || b.score - a.score || a.path.localeCompare(b.path);
}

/** Files matching `query`, grouped by top-level folder; 99-Archive is always last. */
export function searchFiles(query: string, files: readonly PaletteFile[], usage: UsageMap, now: number): PaletteSection[] {
  const scored: { file: PaletteFile; match: FuzzyMatch; tier: number; rank: number; score: number; path: string }[] = [];
  for (const file of files) {
    const match = fuzzyMatch(query, file.name, file.path);
    if (!match) continue;
    scored.push({ file, match, tier: match.tier, rank: rankOf(usage[file.path], file.mtimeMs, now), score: match.score, path: file.path });
  }
  scored.sort(compareResults);

  const groups = new Map<string, PaletteSection>();
  for (const r of scored.slice(0, MAX_RESULTS)) {
    const key = r.file.top;
    let group = groups.get(key);
    if (!group) {
      group = { id: `folder:${key}`, label: key || ROOT_GROUP_LABEL, items: [] };
      if (isArchiveFolder(key)) group.dimmed = true;
      groups.set(key, group);
    }
    group.items.push({ kind: "file", file: r.file, match: r.match });
  }
  // Groups keep the order of their best result (Map insertion order); the archive goes last.
  const list = [...groups.values()];
  return [...list.filter((g) => !g.dimmed), ...list.filter((g) => g.dimmed)];
}

/** "now", "5m", "3h", "2d", "4w" (with `ago`: "just now", "5m ago", …). */
export function relativeTime(ms: number, now: number, options: { ago?: boolean } = {}): string {
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  const suffix = options.ago ? " ago" : "";
  if (s < 60) return options.ago ? "just now" : "now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m${suffix}`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h${suffix}`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d${suffix}`;
  return `${Math.floor(d / 7)}w${suffix}`;
}

/**
 * Before anything is typed: Frequent (decayed use, "12×"), Recent ("2m") and
 * Changed this week (git-dirty or modified in 7 days, "1d ago"). Empty
 * sections are left out. Only files still in the tree are listed.
 */
export function emptyStateSections(
  files: readonly PaletteFile[],
  usage: UsageMap,
  scan: Readonly<Record<string, GitStatus>> | null,
  now: number,
): PaletteSection[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const used = Object.values(usage).filter((u) => byPath.has(u.path));
  const sections: PaletteSection[] = [];

  const frequent = used
    .map((u) => ({ u, score: decay(u.score, u.scoreAt, now) }))
    .filter((x) => x.score > 0.01)
    .sort((a, b) => b.score - a.score || b.u.lastAt - a.u.lastAt)
    .slice(0, SECTION_SIZE);
  if (frequent.length) {
    sections.push({
      id: "frequent",
      label: "Frequent",
      items: frequent.map(({ u }) => ({ kind: "file", file: byPath.get(u.path)!, hint: `${u.views + u.edits}×` })),
    });
  }

  const recent = [...used].sort((a, b) => b.lastAt - a.lastAt).slice(0, SECTION_SIZE);
  if (recent.length) {
    sections.push({
      id: "recent",
      label: "Recent",
      items: recent.map((u) => ({ kind: "file", file: byPath.get(u.path)!, hint: relativeTime(u.lastAt, now) })),
    });
  }

  const weekAgo = now - 7 * DAY_MS;
  const changed = files
    .filter((f) => (scan?.[f.path] !== undefined && scan[f.path] !== "clean") || (f.mtimeMs !== undefined && f.mtimeMs >= weekAgo))
    .sort((a, b) => (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0) || a.path.localeCompare(b.path))
    .slice(0, SECTION_SIZE);
  if (changed.length) {
    sections.push({
      id: "changed",
      label: "Changed this week",
      items: changed.map((f) => {
        const item: FileItem = { kind: "file", file: f };
        if (f.mtimeMs !== undefined) item.hint = relativeTime(f.mtimeMs, now, { ago: true });
        return item;
      }),
    });
  }
  return sections;
}

// ── Commands ──────────────────────────────────────────────────────────────

/** Commands of the SHORTCUTS table, plus the palette's own. */
export type PaletteCommandId = Exclude<CommandId, "openPalette" | "quickOpen"> | "refresh" | "resetAllRankings" | "revealInBrowser";

export interface PaletteCommand {
  id: PaletteCommandId;
  title: string;
  keys?: readonly KeyToken[];
}

const PALETTE_ONLY: readonly PaletteCommand[] = [
  { id: "refresh", title: "Refresh files and git status" },
  { id: "revealInBrowser", title: "Reveal current file in the file browser" },
  { id: "resetAllRankings", title: "Reset all rankings" },
];

const TITLES: Partial<Record<CommandId, string>> = {
  goView: "Go to View",
  goEditor: "Go to Editor",
  goDiff: "Go to Diff",
  toggleBrowser: "Toggle the file browser",
  toggleShortcuts: "Show keyboard shortcuts",
};

/** Every command, in table order. "Reveal" needs an open file. */
export function allCommands(context: { hasFile: boolean }): PaletteCommand[] {
  const fromTable = SHORTCUTS.flatMap((s): PaletteCommand[] => {
    if (!s.command || s.command === "openPalette" || s.command === "quickOpen") return [];
    const command: PaletteCommand = { id: s.command, title: TITLES[s.command] ?? s.description };
    if (s.keys[0]) command.keys = s.keys[0];
    return [command];
  });
  return [...fromTable, ...PALETTE_ONLY].filter((c) => c.id !== "revealInBrowser" || context.hasFile);
}

/** Commands matching `query` (all of them when it is empty), best first. */
export function paletteCommands(query: string, context: { hasFile: boolean }): CommandItem[] {
  const commands = allCommands(context);
  if (!query.trim()) return commands.map((command) => ({ kind: "command", command }));
  return commands
    .flatMap((command, order) => {
      const match = fuzzyMatch(query, command.title, command.title);
      return match ? [{ command, match, order }] : [];
    })
    .sort((a, b) => a.match.tier - b.match.tier || b.match.score - a.match.score || a.order - b.order)
    .map(({ command, match }) => ({ kind: "command", command, ranges: match.nameRanges }));
}

// ── Query and sections together ───────────────────────────────────────────

export type PaletteMode = "all" | "files";

export interface ParsedQuery {
  kind: "files" | "commands";
  text: string;
}

/** A leading ">" lists commands, in either mode (as in VS Code). */
export function parseQuery(raw: string): ParsedQuery {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith(">")) return { kind: "commands", text: trimmed.slice(1).trim() };
  return { kind: "files", text: raw.trim() };
}

export interface PaletteContext {
  files: readonly PaletteFile[];
  usage: UsageMap;
  scan: Readonly<Record<string, GitStatus>> | null;
  now: number;
  hasFile: boolean;
}

/** At most this many commands trail the file results in "all" mode. */
export const MIXED_COMMANDS = 3;

export function paletteSections(raw: string, mode: PaletteMode, ctx: PaletteContext): PaletteSection[] {
  const q = parseQuery(raw);
  if (q.kind === "commands") {
    const items = paletteCommands(q.text, ctx);
    return items.length ? [{ id: "commands", label: "Commands", items }] : [];
  }
  if (!q.text) return emptyStateSections(ctx.files, ctx.usage, ctx.scan, ctx.now);
  const sections = searchFiles(q.text, ctx.files, ctx.usage, ctx.now);
  if (mode === "all") {
    const commands = paletteCommands(q.text, ctx).slice(0, MIXED_COMMANDS);
    if (commands.length) sections.push({ id: "commands", label: "Commands", items: commands });
  }
  return sections;
}

/** The sections' items in display order: the index the keyboard moves through. */
export function flatItems(sections: readonly PaletteSection[]): PaletteItem[] {
  return sections.flatMap((s) => s.items);
}

export function itemKey(sectionId: string, item: PaletteItem): string {
  return item.kind === "file" ? `${sectionId}|${item.file.path}` : `${sectionId}|cmd:${item.command.id}`;
}

// ── Keys ──────────────────────────────────────────────────────────────────

export interface PaletteKeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export type PaletteKeyAction =
  | { type: "move"; index: number }
  | { type: "open"; target: "current" | "editor" | "reveal" }
  | { type: "actions" }
  | { type: "close" };

/**
 * A key in the palette's input. ↑/↓ wrap. Enter opens in the current page
 * type, Mod+Enter in the Editor, Shift+Enter reveals in the browser. Mod+K
 * opens the actions menu. Returns null for keys the input should keep.
 */
export function paletteKey(e: PaletteKeyLike, state: { index: number; count: number }, mac: boolean): PaletteKeyAction | null {
  const mod = mac ? e.metaKey : e.ctrlKey;
  const { index, count } = state;
  switch (e.key) {
    case "ArrowDown":
      return { type: "move", index: count === 0 ? 0 : (index + 1) % count };
    case "ArrowUp":
      return { type: "move", index: count === 0 ? 0 : (index - 1 + count) % count };
    case "Enter":
      if (count === 0) return null;
      if (mod) return { type: "open", target: "editor" };
      if (e.shiftKey) return { type: "open", target: "reveal" };
      return { type: "open", target: "current" };
    case "Escape":
      return { type: "close" };
  }
  if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") return { type: "actions" };
  return null;
}
