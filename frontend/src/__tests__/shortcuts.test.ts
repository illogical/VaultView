import { describe, expect, it } from "vitest";
import {
  type KeyLike,
  SHORTCUTS,
  formatKeys,
  groupShortcuts,
  isMacPlatform,
  isTypingTarget,
  matchShortcut,
} from "../lib/shortcuts.js";

const key = (k: string, patch: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  code: "",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...patch,
});

const pc = { typing: false, mac: false };
const mac = { typing: false, mac: true };

describe("matchShortcut", () => {
  it("Ctrl+B elsewhere and ⌘B on a Mac toggle the browser", () => {
    expect(matchShortcut(key("b", { ctrlKey: true }), pc)).toBe("toggleBrowser");
    expect(matchShortcut(key("B", { ctrlKey: true }), pc)).toBe("toggleBrowser"); // Caps Lock
    expect(matchShortcut(key("b", { metaKey: true }), mac)).toBe("toggleBrowser");
  });

  it("Mod+K opens the palette and Mod+P opens it for files, also while typing", () => {
    expect(matchShortcut(key("k", { ctrlKey: true }), pc)).toBe("openPalette");
    expect(matchShortcut(key("k", { metaKey: true }), mac)).toBe("openPalette");
    expect(matchShortcut(key("p", { ctrlKey: true }), pc)).toBe("quickOpen");
    expect(matchShortcut(key("P", { metaKey: true }), mac)).toBe("quickOpen");
    expect(matchShortcut(key("k", { ctrlKey: true }), { typing: true, mac: false })).toBe("openPalette");
    expect(matchShortcut(key("p", { ctrlKey: true, shiftKey: true }), pc)).toBeNull();
    expect(matchShortcut(key("k", { ctrlKey: true }), mac)).toBeNull();
  });

  it("ignores the other platform's modifier and extra modifiers", () => {
    expect(matchShortcut(key("b", { ctrlKey: true }), mac)).toBeNull();
    expect(matchShortcut(key("b", { metaKey: true }), pc)).toBeNull();
    expect(matchShortcut(key("B", { ctrlKey: true, shiftKey: true }), pc)).toBeNull();
    expect(matchShortcut(key("b", { ctrlKey: true, altKey: true }), pc)).toBeNull();
    expect(matchShortcut(key("b"), pc)).toBeNull();
  });

  it("Alt+1/2/3 go to View, Editor, Diff by physical key", () => {
    expect(matchShortcut(key("1", { altKey: true, code: "Digit1" }), pc)).toBe("goView");
    expect(matchShortcut(key("2", { altKey: true, code: "Digit2" }), pc)).toBe("goEditor");
    expect(matchShortcut(key("3", { altKey: true, code: "Digit3" }), pc)).toBe("goDiff");
    // Option+1 on a Mac reports "¡".
    expect(matchShortcut(key("¡", { altKey: true, code: "Digit1" }), mac)).toBe("goView");
    expect(matchShortcut(key("4", { altKey: true, code: "Digit4" }), pc)).toBeNull();
    expect(matchShortcut(key("1", { altKey: true, ctrlKey: true, code: "Digit1" }), pc)).toBeNull();
  });

  it("? toggles the shortcuts overlay, with Shift as typed", () => {
    expect(matchShortcut(key("?", { shiftKey: true, code: "Slash" }), pc)).toBe("toggleShortcuts");
    expect(matchShortcut(key("?", { shiftKey: true }), mac)).toBe("toggleShortcuts");
    expect(matchShortcut(key("?", { ctrlKey: true }), pc)).toBeNull();
  });

  it("while typing, only whileTyping shortcuts fire", () => {
    const typing = { typing: true, mac: false };
    expect(matchShortcut(key("?", { shiftKey: true }), typing)).toBeNull();
    expect(matchShortcut(key("b", { ctrlKey: true }), typing)).toBe("toggleBrowser");
    expect(matchShortcut(key("2", { altKey: true, code: "Digit2" }), typing)).toBe("goEditor");
  });

  it("leaves keys that are handled elsewhere alone", () => {
    expect(matchShortcut(key("s", { ctrlKey: true }), pc)).toBeNull();
    expect(matchShortcut(key("F7"), pc)).toBeNull();
    expect(matchShortcut(key("Escape"), pc)).toBeNull();
  });
});

describe("SHORTCUTS", () => {
  it("has unique ids and one entry per command", () => {
    const ids = SHORTCUTS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const commands = SHORTCUTS.flatMap((s) => (s.command ? [s.command] : []));
    expect(new Set(commands).size).toBe(commands.length);
    expect(commands.sort()).toEqual(["goDiff", "goEditor", "goView", "openPalette", "quickOpen", "toggleBrowser", "toggleShortcuts"]);
  });

  it("lists the keys that already exist (save, diff stepping, Escape)", () => {
    const ids = SHORTCUTS.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(["save", "diff-next", "diff-prev", "close", "indent"]));
  });
});

describe("formatKeys", () => {
  it("uses symbols on a Mac and words elsewhere", () => {
    expect(formatKeys(["Mod", "B"], true)).toEqual(["⌘", "B"]);
    expect(formatKeys(["Mod", "B"], false)).toEqual(["Ctrl", "B"]);
    expect(formatKeys(["Shift", "F7"], true)).toEqual(["⇧", "F7"]);
    expect(formatKeys(["Alt", "1"], false)).toEqual(["Alt", "1"]);
  });
});

describe("groupShortcuts", () => {
  it("groups in table order", () => {
    expect(groupShortcuts().map(([g]) => g)).toEqual(["App", "Search palette", "File browser", "Editor", "Diff"]);
    const app = groupShortcuts().find(([g]) => g === "App")![1];
    expect(app[0]!.id).toBe("toggle-browser");
  });
});

describe("isMacPlatform", () => {
  it("recognizes macOS and iOS platform strings", () => {
    expect(isMacPlatform("MacIntel")).toBe(true);
    expect(isMacPlatform("macOS")).toBe(true);
    expect(isMacPlatform("iPad")).toBe(true);
    expect(isMacPlatform("Win32")).toBe(false);
    expect(isMacPlatform("Windows")).toBe(false);
    expect(isMacPlatform(undefined)).toBe(false);
  });
});

describe("isTypingTarget", () => {
  // Minimal element stand-ins: only `closest` is read.
  const el = (matches: boolean) => ({ closest: () => (matches ? {} : null) }) as unknown as Element;

  it("is true inside text fields and false elsewhere", () => {
    expect(isTypingTarget(el(true))).toBe(true);
    expect(isTypingTarget(el(false))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(undefined)).toBe(false);
  });
});
