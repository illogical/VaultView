import { describe, expect, it } from "vitest";
import { type BrowserPanes, type Cursor, browserKey, cursorFor, initialCursor, isBrowserKey, pathAt } from "../lib/browser-keys.js";

/**
 * The chain for the open folder "10-Projects/VaultView" when VaultView has
 * subfolders: root (10-Projects open), 10-Projects (VaultView open),
 * VaultView's subfolders (nothing open yet), then VaultView's files.
 */
const panes: BrowserPanes = {
  folders: [
    { paths: ["00-Inbox", "10-Projects", "99-Archive"], selected: 1 },
    { paths: ["10-Projects/HomeBase", "10-Projects/VaultView"], selected: 1 },
    { paths: ["10-Projects/VaultView/docs", "10-Projects/VaultView/plans"], selected: -1 },
  ],
  files: { paths: ["10-Projects/VaultView/a.md", "10-Projects/VaultView/b.md", "10-Projects/VaultView/c.md"], selected: 1 },
};

const at = (pane: Cursor["pane"], index: number): Cursor => ({ pane, index });

describe("isBrowserKey", () => {
  it("knows the arrows, Home, End and Enter only", () => {
    expect(isBrowserKey("ArrowLeft")).toBe(true);
    expect(isBrowserKey("Enter")).toBe(true);
    expect(isBrowserKey("a")).toBe(false);
    expect(isBrowserKey("Tab")).toBe(false);
  });
});

describe("browserKey: folder columns", () => {
  it("ignores keys that aren't browser keys", () => {
    expect(browserKey("Tab", panes, at(0, 1))).toBeNull();
    expect(browserKey("x", panes, at(0, 1))).toBeNull();
  });

  it("Up/Down open the previous or next folder, focus staying in the column", () => {
    expect(browserKey("ArrowDown", panes, at(0, 1))).toEqual({ cursor: at(0, 2), navigate: "99-Archive" });
    expect(browserKey("ArrowUp", panes, at(0, 1))).toEqual({ cursor: at(0, 0), navigate: "00-Inbox" });
  });

  it("stops at the ends without reopening the open folder", () => {
    const top = { ...panes, folders: [{ paths: ["a", "b"], selected: 0 }] };
    expect(browserKey("ArrowUp", top, at(0, 0))).toEqual({ cursor: at(0, 0) });
    expect(browserKey("Home", top, at(0, 0))).toEqual({ cursor: at(0, 0) });
  });

  it("Home/End open the first or last folder", () => {
    expect(browserKey("Home", panes, at(1, 1))).toEqual({ cursor: at(1, 0), navigate: "10-Projects/HomeBase" });
    expect(browserKey("End", panes, at(0, 0))).toEqual({ cursor: at(0, 2), navigate: "99-Archive" });
  });

  it("Down from a focused but unopened folder opens the next one", () => {
    expect(browserKey("ArrowDown", panes, at(2, 0))).toEqual({ cursor: at(2, 1), navigate: "10-Projects/VaultView/plans" });
  });

  it("Enter opens the focused folder, closing its deeper columns", () => {
    expect(browserKey("Enter", panes, at(1, 1))).toEqual({ cursor: at(1, 1), navigate: "10-Projects/VaultView" });
  });

  it("Right moves focus to the child column's selected item, without opening anything", () => {
    expect(browserKey("ArrowRight", panes, at(0, 1))).toEqual({ cursor: at(1, 1) });
  });

  it("Right lands on the first item of a child column with nothing open", () => {
    expect(browserKey("ArrowRight", panes, at(1, 1))).toEqual({ cursor: at(2, 0) });
  });

  it("Right from the open folder's subfolder column goes on to its files, opening nothing", () => {
    expect(browserKey("ArrowRight", panes, at(2, 0))).toEqual({ cursor: at("files", 1) });
  });

  it("Right from the deepest column with its folder open goes to the files, on the open file", () => {
    const leaf: BrowserPanes = { ...panes, folders: panes.folders.slice(0, 2) };
    expect(browserKey("ArrowRight", leaf, at(1, 1))).toEqual({ cursor: at("files", 1) });
  });

  it("Right into files with no open file lands on the first file", () => {
    const leaf: BrowserPanes = { folders: panes.folders.slice(0, 2), files: { ...panes.files, selected: -1 } };
    expect(browserKey("ArrowRight", leaf, at(1, 1))).toEqual({ cursor: at("files", 0) });
  });

  it("Right stays put when there are no files", () => {
    const empty: BrowserPanes = { folders: panes.folders.slice(0, 2), files: { paths: [], selected: -1 } };
    expect(browserKey("ArrowRight", empty, at(1, 1))).toEqual({ cursor: at(1, 1) });
  });

  it("Left moves focus to the parent column's selected folder", () => {
    expect(browserKey("ArrowLeft", panes, at(2, 0))).toEqual({ cursor: at(1, 1) });
    expect(browserKey("ArrowLeft", panes, at(1, 0))).toEqual({ cursor: at(0, 1) });
  });

  it("Left in the root column stays put", () => {
    expect(browserKey("ArrowLeft", panes, at(0, 1))).toEqual({ cursor: at(0, 1) });
  });

  it("entering a rail expands it", () => {
    const railed: BrowserPanes = { ...panes, folders: panes.folders.map((f, i) => (i === 1 ? { ...f, rail: true } : f)) };
    expect(browserKey("ArrowLeft", railed, at(2, 0))).toEqual({ cursor: at(1, 1), expandRail: 1 });
    expect(browserKey("ArrowRight", railed, at(0, 1))).toEqual({ cursor: at(1, 1), expandRail: 1 });
  });

  it("Left then Right, Right returns to the same place without changing what is open", () => {
    let cursor = at("files", 1);
    const steps = ["ArrowLeft", "ArrowLeft", "ArrowRight", "ArrowRight"].map((key) => {
      const action = browserKey(key, panes, cursor)!;
      cursor = action.cursor;
      return action;
    });
    expect(steps.some((s) => s.navigate !== undefined || s.open !== undefined)).toBe(false);
    expect(steps.map((s) => s.cursor)).toEqual([at(2, 0), at(1, 1), at(2, 0), at("files", 1)]);
  });

  it("an empty column swallows Up/Down without moving", () => {
    const empty: BrowserPanes = { folders: [{ paths: [], selected: -1 }], files: { paths: [], selected: -1 } };
    expect(browserKey("ArrowDown", empty, at(0, 0))).toEqual({ cursor: at(0, 0) });
    expect(browserKey("Enter", empty, at(0, 0))).toEqual({ cursor: at(0, 0) });
  });
});

describe("browserKey: files", () => {
  it("Up/Down move focus without opening", () => {
    expect(browserKey("ArrowDown", panes, at("files", 1))).toEqual({ cursor: at("files", 2) });
    expect(browserKey("ArrowUp", panes, at("files", 1))).toEqual({ cursor: at("files", 0) });
  });

  it("clamps at the ends, and Home/End jump there", () => {
    expect(browserKey("ArrowDown", panes, at("files", 2))).toEqual({ cursor: at("files", 2) });
    expect(browserKey("ArrowUp", panes, at("files", 0))).toEqual({ cursor: at("files", 0) });
    expect(browserKey("Home", panes, at("files", 2))).toEqual({ cursor: at("files", 0) });
    expect(browserKey("End", panes, at("files", 0))).toEqual({ cursor: at("files", 2) });
  });

  it("Enter opens the focused file", () => {
    expect(browserKey("Enter", panes, at("files", 2))).toEqual({ cursor: at("files", 2), open: "10-Projects/VaultView/c.md" });
  });

  it("Left goes back to the deepest folder column; Right stays put", () => {
    expect(browserKey("ArrowLeft", panes, at("files", 2))).toEqual({ cursor: at(2, 0) });
    expect(browserKey("ArrowRight", panes, at("files", 2))).toEqual({ cursor: at("files", 2) });
  });
});

describe("initialCursor", () => {
  it("starts on the open file", () => {
    expect(initialCursor(panes)).toEqual(at("files", 1));
  });

  it("else on the open folder, in the deepest column that has one", () => {
    expect(initialCursor({ ...panes, files: { ...panes.files, selected: -1 } })).toEqual(at(1, 1));
  });

  it("else on the root's first folder", () => {
    expect(initialCursor({ folders: [{ paths: ["a"], selected: -1 }], files: { paths: [], selected: -1 } })).toEqual(at(0, 0));
  });
});

describe("cursorFor", () => {
  it("with no cursor yet, uses the initial cursor", () => {
    expect(cursorFor(panes, null)).toEqual(at("files", 1));
  });

  it("follows the same path when it moved within the pane", () => {
    const refreshed: BrowserPanes = { ...panes, files: { paths: ["x.md", ...panes.files.paths], selected: 2 } };
    expect(cursorFor(refreshed, at("files", 2), "10-Projects/VaultView/b.md")).toEqual(at("files", 2));
    expect(cursorFor(refreshed, at("files", 0), "10-Projects/VaultView/a.md")).toEqual(at("files", 1));
  });

  it("falls back to the pane's open folder, then the nearest index", () => {
    expect(cursorFor(panes, at(1, 0), "gone")).toEqual(at(1, 1));
    expect(cursorFor(panes, at(2, 5), "gone")).toEqual(at(2, 1));
  });

  it("moves to the deepest folder column when its pane is gone or the files are empty", () => {
    const shallow: BrowserPanes = { folders: panes.folders.slice(0, 2), files: { paths: [], selected: -1 } };
    expect(cursorFor(shallow, at(2, 0), "10-Projects/VaultView/docs")).toEqual(at(1, 1));
    expect(cursorFor(shallow, at("files", 1), "10-Projects/VaultView/b.md")).toEqual(at(1, 1));
  });
});

describe("pathAt", () => {
  it("returns the path under the cursor, or undefined", () => {
    expect(pathAt(panes, at(0, 2))).toBe("99-Archive");
    expect(pathAt(panes, at("files", 0))).toBe("10-Projects/VaultView/a.md");
    expect(pathAt(panes, at(5, 0))).toBeUndefined();
  });
});
