/**
 * Every keyboard shortcut, in one table (docs/features/2026-12-22-keyboard-shortcuts.md).
 * The "?" overlay is drawn from it, and so are the commands of the search
 * palette later (Phase 3l). An entry with a `command` is run by the app-wide
 * listener. One without is handled elsewhere (the editor, the diff view, the
 * file browser) and is listed so the overlay is complete.
 */

export type CommandId = "toggleBrowser" | "goView" | "goEditor" | "goDiff" | "toggleShortcuts" | "openPalette" | "quickOpen";

export type ShortcutGroup = "App" | "Search palette" | "File browser" | "Editor" | "Diff";

/** Key tokens: `Mod` is ⌘ on a Mac and Ctrl elsewhere; `/` separates alternatives in one label. */
export type KeyToken = "Mod" | "Alt" | "Shift" | (string & {});

export interface Shortcut {
  id: string;
  group: ShortcutGroup;
  /** One or more key combinations, each a list of tokens. */
  keys: readonly (readonly KeyToken[])[];
  description: string;
  command?: CommandId;
  /** Also fires while focus is in a text field. */
  whileTyping?: boolean;
}

export const SHORTCUTS: readonly Shortcut[] = [
  { id: "toggle-browser", group: "App", keys: [["Mod", "B"]], description: "Show or focus the file browser; again to hide it", command: "toggleBrowser", whileTyping: true },
  { id: "palette", group: "App", keys: [["Mod", "K"]], description: "Search files and commands", command: "openPalette", whileTyping: true },
  { id: "quick-open", group: "App", keys: [["Mod", "P"]], description: "Open a file by name", command: "quickOpen", whileTyping: true },
  { id: "go-view", group: "App", keys: [["Alt", "1"]], description: "View", command: "goView", whileTyping: true },
  { id: "go-editor", group: "App", keys: [["Alt", "2"]], description: "Editor", command: "goEditor", whileTyping: true },
  { id: "go-diff", group: "App", keys: [["Alt", "3"]], description: "Diff", command: "goDiff", whileTyping: true },
  { id: "shortcuts", group: "App", keys: [["?"]], description: "Show these shortcuts", command: "toggleShortcuts" },
  { id: "close", group: "App", keys: [["Esc"]], description: "Close this overlay, a menu, or the file browser" },

  { id: "palette-move", group: "Search palette", keys: [["↑"], ["↓"]], description: "Previous or next result" },
  { id: "palette-open", group: "Search palette", keys: [["Enter"]], description: "Open in the current page type" },
  { id: "palette-editor", group: "Search palette", keys: [["Mod", "Enter"]], description: "Open in the Editor" },
  { id: "palette-reveal", group: "Search palette", keys: [["Shift", "Enter"]], description: "Reveal in the file browser" },
  { id: "palette-actions", group: "Search palette", keys: [["Mod", "K"]], description: "Actions for the selected file" },
  { id: "palette-commands", group: "Search palette", keys: [[">"]], description: "Type first to list commands" },

  { id: "browser-move", group: "File browser", keys: [["↑"], ["↓"]], description: "Previous or next item (in a folder column, opens it)" },
  { id: "browser-ends", group: "File browser", keys: [["Home"], ["End"]], description: "First or last item" },
  { id: "browser-child", group: "File browser", keys: [["→"]], description: "Into the child column, or the files" },
  { id: "browser-parent", group: "File browser", keys: [["←"]], description: "Back to the parent column" },
  { id: "browser-open", group: "File browser", keys: [["Enter"]], description: "Open the folder or file" },

  { id: "save", group: "Editor", keys: [["Mod", "S"]], description: "Save" },
  { id: "indent", group: "Editor", keys: [["Tab"]], description: "Indent two spaces" },

  { id: "diff-next", group: "Diff", keys: [["F7"]], description: "Next difference" },
  { id: "diff-prev", group: "Diff", keys: [["Shift", "F7"]], description: "Previous difference" },
];

/** The fields of a KeyboardEvent the matcher reads. */
export interface KeyLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export interface MatchContext {
  /** Focus is in a text field (`isTypingTarget`). */
  typing: boolean;
  mac: boolean;
}

const COMMANDS: ReadonlyMap<CommandId, Shortcut> = new Map(
  SHORTCUTS.filter((s): s is Shortcut & { command: CommandId } => s.command !== undefined).map((s) => [s.command, s]),
);

function commandFor(e: KeyLike, mac: boolean): CommandId | null {
  const mod = mac ? e.metaKey : e.ctrlKey;
  // The other platform's modifier means some other shortcut (Ctrl+B on a Mac is not ⌘B).
  const otherMod = mac ? e.ctrlKey : e.metaKey;
  if (otherMod) return null;

  if (mod && !e.altKey && !e.shiftKey) {
    const key = e.key.toLowerCase();
    if (key === "b") return "toggleBrowser";
    if (key === "k") return "openPalette";
    if (key === "p") return "quickOpen";
  }
  // By physical key: Option+1 on a Mac reports key "¡".
  if (e.altKey && !mod && !e.shiftKey) {
    if (e.code === "Digit1") return "goView";
    if (e.code === "Digit2") return "goEditor";
    if (e.code === "Digit3") return "goDiff";
  }
  if (e.key === "?" && !mod && !e.altKey) return "toggleShortcuts";
  return null;
}

/** The app-wide command `e` triggers, or null. Commands that aren't `whileTyping` don't fire in a text field. */
export function matchShortcut(e: KeyLike, { typing, mac }: MatchContext): CommandId | null {
  const command = commandFor(e, mac);
  if (!command) return null;
  if (typing && !COMMANDS.get(command)?.whileTyping) return null;
  return command;
}

const MAC_LABELS: Record<string, string> = { Mod: "⌘", Alt: "⌥", Shift: "⇧" };
const PC_LABELS: Record<string, string> = { Mod: "Ctrl", Alt: "Alt", Shift: "Shift" };

/** Labels for one key combination: `["⌘", "B"]` on a Mac, `["Ctrl", "B"]` elsewhere. */
export function formatKeys(keys: readonly KeyToken[], mac: boolean): string[] {
  const labels = mac ? MAC_LABELS : PC_LABELS;
  return keys.map((k) => labels[k] ?? k);
}

/** Shortcuts by group, in table order, for the overlay. */
export function groupShortcuts(shortcuts: readonly Shortcut[] = SHORTCUTS): [ShortcutGroup, Shortcut[]][] {
  const groups = new Map<ShortcutGroup, Shortcut[]>();
  for (const s of shortcuts) {
    const list = groups.get(s.group) ?? [];
    list.push(s);
    groups.set(s.group, list);
  }
  return [...groups];
}

/** From `navigator.userAgentData?.platform ?? navigator.platform`. */
export function isMacPlatform(platform: string | undefined): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform ?? "");
}

/** Text fields, where single-key shortcuts must not fire (the same check as DiffView's F7). */
export function isTypingTarget(el: Element | null | undefined): boolean {
  if (!el || typeof el.closest !== "function") return false;
  return el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null;
}
