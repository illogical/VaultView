import { describe, expect, it } from "vitest";
import { DAY_MS, type UsageEntry, applyEvent } from "../lib/frecency.js";
import {
  type PaletteFile,
  type PaletteKeyLike,
  allCommands,
  emptyStateSections,
  flatItems,
  flattenFiles,
  paletteCommands,
  paletteKey,
  paletteSections,
  parseQuery,
  relativeTime,
  searchFiles,
} from "../lib/palette-model.js";
import type { TreeNode } from "../lib/types.js";

const NOW = Date.UTC(2026, 11, 22, 12);

const tree: TreeNode[] = [
  {
    name: "00-Inbox",
    path: "00-Inbox",
    type: "folder",
    children: [
      { name: "2026-12-20_plan-draft.md", path: "00-Inbox/2026-12-20_plan-draft.md", type: "file", mtimeMs: NOW - 2 * DAY_MS },
      { name: "ideas.md", path: "00-Inbox/ideas.md", type: "file", mtimeMs: NOW - 30 * DAY_MS },
    ],
  },
  {
    name: "10-Projects",
    path: "10-Projects",
    type: "folder",
    children: [
      {
        name: "VaultView",
        path: "10-Projects/VaultView",
        type: "folder",
        children: [{ name: "plan.md", path: "10-Projects/VaultView/plan.md", type: "file", mtimeMs: NOW - 60 * DAY_MS }],
      },
    ],
  },
  {
    name: "99-Archive",
    path: "99-Archive",
    type: "folder",
    children: [{ name: "plan.md", path: "99-Archive/plan.md", type: "file", mtimeMs: NOW - 90 * DAY_MS }],
  },
  { name: "README.md", path: "README.md", type: "file", mtimeMs: NOW - 90 * DAY_MS },
];
const files = flattenFiles(tree);

const used = (path: string, events: ("view" | "edit")[], at = NOW): UsageEntry => {
  let e: UsageEntry | undefined;
  for (const kind of events) e = applyEvent(e, path, kind, at);
  return e!;
};

describe("flattenFiles", () => {
  it("lists files with their top-level folder and subfolder", () => {
    expect(files.map((f) => [f.path, f.top, f.sub])).toEqual([
      ["00-Inbox/2026-12-20_plan-draft.md", "00-Inbox", ""],
      ["00-Inbox/ideas.md", "00-Inbox", ""],
      ["10-Projects/VaultView/plan.md", "10-Projects", "VaultView"],
      ["99-Archive/plan.md", "99-Archive", ""],
      ["README.md", "", ""],
    ]);
    expect(files[0]!.mtimeMs).toBe(NOW - 2 * DAY_MS);
  });
});

describe("searchFiles", () => {
  const paths = (sections: ReturnType<typeof searchFiles>) => sections.map((s) => [s.label, s.items.map((i) => (i.kind === "file" ? i.file.path : ""))]);

  it("groups by top-level folder, best group first, archive last and dimmed", () => {
    const sections = searchFiles("plan", files, {}, NOW);
    expect(paths(sections)).toEqual([
      ["10-Projects", ["10-Projects/VaultView/plan.md"]], // exact name (tier 0)
      ["00-Inbox", ["00-Inbox/2026-12-20_plan-draft.md"]], // prefix after the stamp (tier 1)
      ["99-Archive", ["99-Archive/plan.md"]],
    ]);
    expect(sections.at(-1)!.dimmed).toBe(true);
  });

  it("usage breaks ties inside a tier but never crosses one", () => {
    const set: PaletteFile[] = [
      { path: "a/plan.md", name: "plan.md", top: "a", sub: "" },
      { path: "b/plan.md", name: "plan.md", top: "b", sub: "" },
      { path: "c/plan-x.md", name: "plan-x.md", top: "c", sub: "" },
    ];
    const order = (usage: Record<string, UsageEntry>) =>
      flatItems(searchFiles("plan", set, usage, NOW)).map((i) => (i.kind === "file" ? i.file.path : ""));
    expect(order({})).toEqual(["a/plan.md", "b/plan.md", "c/plan-x.md"]);
    expect(order({ "b/plan.md": used("b/plan.md", ["view"]) })).toEqual(["b/plan.md", "a/plan.md", "c/plan-x.md"]);
    // A heavily used prefix match (tier 1) stays behind both exact names (tier 0).
    expect(order({ "c/plan-x.md": used("c/plan-x.md", ["edit", "edit", "edit"]) })).toEqual(["a/plan.md", "b/plan.md", "c/plan-x.md"]);
  });

  it("a recently modified file ranks ahead of an old one in the same tier", () => {
    const set: PaletteFile[] = [
      { path: "a/plan.md", name: "plan.md", top: "a", sub: "", mtimeMs: NOW - 60 * DAY_MS },
      { path: "b/plan.md", name: "plan.md", top: "b", sub: "", mtimeMs: NOW - 60_000 },
    ];
    expect(searchFiles("plan", set, {}, NOW)[0]!.label).toBe("b");
  });

  it("puts root files in the Vault group", () => {
    expect(paths(searchFiles("readme", files, {}, NOW))).toEqual([["Vault", ["README.md"]]]);
  });

  it("caps the results", () => {
    const many: PaletteFile[] = Array.from({ length: 100 }, (_, i) => ({ path: `a/n${i}.md`, name: `n${i}.md`, top: "a", sub: "" }));
    expect(flatItems(searchFiles("n", many, {}, NOW))).toHaveLength(60);
  });
});

describe("emptyStateSections", () => {
  it("Frequent, Recent and Changed this week, with hints", () => {
    const usage = {
      "00-Inbox/ideas.md": used("00-Inbox/ideas.md", ["view", "view", "view"], NOW - 3 * DAY_MS),
      "README.md": used("README.md", ["view"], NOW - 2 * 60_000),
      "gone.md": used("gone.md", ["edit"], NOW), // no longer in the tree
    };
    const sections = emptyStateSections(files, usage, { "10-Projects/VaultView/plan.md": "modified" }, NOW);
    const view = sections.map((s) => [s.label, s.items.map((i) => (i.kind === "file" ? [i.file.path, i.hint] : []))]);
    expect(view).toEqual([
      ["Frequent", [["00-Inbox/ideas.md", "3×"], ["README.md", "1×"]]],
      ["Recent", [["README.md", "2m"], ["00-Inbox/ideas.md", "3d"]]],
      [
        "Changed this week",
        [
          ["00-Inbox/2026-12-20_plan-draft.md", "2d ago"],
          ["10-Projects/VaultView/plan.md", "8w ago"], // dirty in git, though old on disk
        ],
      ],
    ]);
  });

  it("leaves empty sections out", () => {
    expect(emptyStateSections([], {}, null, NOW)).toEqual([]);
  });
});

describe("relativeTime", () => {
  it("formats short ages", () => {
    expect(relativeTime(NOW - 5_000, NOW)).toBe("now");
    expect(relativeTime(NOW - 5_000, NOW, { ago: true })).toBe("just now");
    expect(relativeTime(NOW - 2 * 60_000, NOW)).toBe("2m");
    expect(relativeTime(NOW - 3 * 3_600_000, NOW, { ago: true })).toBe("3h ago");
    expect(relativeTime(NOW - DAY_MS, NOW, { ago: true })).toBe("1d ago");
    expect(relativeTime(NOW - 15 * DAY_MS, NOW)).toBe("2w");
  });
});

describe("commands", () => {
  it("come from SHORTCUTS plus the palette's own, without the palette keys", () => {
    const ids = allCommands({ hasFile: true }).map((c) => c.id);
    expect(ids).toEqual(["toggleBrowser", "goView", "goEditor", "goDiff", "toggleShortcuts", "refresh", "revealInBrowser", "resetAllRankings"]);
    expect(allCommands({ hasFile: false }).map((c) => c.id)).not.toContain("revealInBrowser");
    expect(allCommands({ hasFile: true })[0]!.keys).toEqual(["Mod", "B"]);
  });

  it("filter fuzzily", () => {
    expect(paletteCommands("reset", { hasFile: false })[0]!.command.id).toBe("resetAllRankings");
    expect(paletteCommands("edit", { hasFile: false })[0]!.command.id).toBe("goEditor");
  });

  it("> lists commands only; in all mode a few trail the files", () => {
    expect(parseQuery(" > reset ")).toEqual({ kind: "commands", text: "reset" });
    expect(parseQuery("plan")).toEqual({ kind: "files", text: "plan" });
    const ctx = { files, usage: {}, scan: null, now: NOW, hasFile: false };
    expect(paletteSections(">", "files", ctx)[0]!.id).toBe("commands");
    expect(paletteSections("re", "files", ctx).some((s) => s.id === "commands")).toBe(false);
    const all = paletteSections("re", "all", ctx);
    expect(all.at(-1)!.id).toBe("commands");
    expect(all.at(-1)!.items.length).toBeLessThanOrEqual(3);
  });
});

describe("paletteKey", () => {
  const k = (key: string, patch: Partial<PaletteKeyLike> = {}): PaletteKeyLike => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...patch,
  });
  const at = (index: number) => ({ index, count: 3 });

  it("moves with wrap", () => {
    expect(paletteKey(k("ArrowDown"), at(0), false)).toEqual({ type: "move", index: 1 });
    expect(paletteKey(k("ArrowDown"), at(2), false)).toEqual({ type: "move", index: 0 });
    expect(paletteKey(k("ArrowUp"), at(0), false)).toEqual({ type: "move", index: 2 });
  });

  it("Enter opens here, Mod+Enter in the editor, Shift+Enter reveals", () => {
    expect(paletteKey(k("Enter"), at(0), false)).toEqual({ type: "open", target: "current" });
    expect(paletteKey(k("Enter", { ctrlKey: true }), at(0), false)).toEqual({ type: "open", target: "editor" });
    expect(paletteKey(k("Enter", { metaKey: true }), at(0), true)).toEqual({ type: "open", target: "editor" });
    expect(paletteKey(k("Enter", { shiftKey: true }), at(0), false)).toEqual({ type: "open", target: "reveal" });
    expect(paletteKey(k("Enter"), { index: 0, count: 0 }, false)).toBeNull();
  });

  it("Esc closes, Mod+K opens actions, other keys stay with the input", () => {
    expect(paletteKey(k("Escape"), at(0), false)).toEqual({ type: "close" });
    expect(paletteKey(k("k", { ctrlKey: true }), at(0), false)).toEqual({ type: "actions" });
    expect(paletteKey(k("k", { metaKey: true }), at(0), false)).toBeNull();
    expect(paletteKey(k("a"), at(0), false)).toBeNull();
  });
});
