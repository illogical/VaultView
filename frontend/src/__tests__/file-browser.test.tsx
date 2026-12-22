import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FileBrowserColumnsView,
  resolveDotStatus,
  type FileBrowserColumnsViewProps,
} from "../components/doc/FileBrowserColumns.js";
import { buildChain } from "../components/doc/FolderChain.js";
import type { GitStatus, TreeNode } from "../lib/types.js";

// docs/features/2026-12-22-folder-column-chain-and-tree-cache.md: the root
// stays open, each level of the open path gets a column, and the browser never
// claims the vault is empty while it is still loading.

const noop = () => undefined;
const file = (path: string): TreeNode => ({ name: path.split("/").at(-1)!, path, type: "file" });
const folder = (path: string, children: TreeNode[]): TreeNode => ({
  name: path.split("/").at(-1)!,
  path,
  type: "folder",
  children,
});

const TREE: TreeNode[] = [
  folder("00-Inbox", [file("00-Inbox/inbox note.md")]),
  folder("06-Weekly", [
    folder("06-Weekly/digests", [
      folder("06-Weekly/digests/2026-05-02_weekly", [file("06-Weekly/digests/2026-05-02_weekly/2026-05-02_weekly.md")]),
      folder("06-Weekly/digests/2026-05-09_weekly", []),
    ]),
    folder("06-Weekly/reviews", []),
  ]),
  folder("10-Projects", []),
  file("index.md"),
  file("notes.md"),
];

function view(overrides: Partial<FileBrowserColumnsViewProps>): string {
  const props: FileBrowserColumnsViewProps = {
    tree: TREE,
    error: null,
    scanFailed: false,
    resolveStatus: () => undefined,
    folder: "",
    onFolderChange: noop,
    selectedPath: null,
    onOpenFile: noop,
    containerWidth: 2400,
    ...overrides,
  };
  return renderToStaticMarkup(<FileBrowserColumnsView {...props} />);
}

describe("FileBrowserColumnsView: loading", () => {
  it("shows the skeleton while nothing is loaded or cached, not empty lists", () => {
    const html = view({ tree: null });
    expect(html).toContain("skeleton-bar");
    expect(html).toContain("Loading vault files");
    expect(html).not.toContain("No files");
  });

  it("shows only the error when the tree failed and nothing is cached", () => {
    const html = view({ tree: null, error: "Request failed: 500" });
    expect(html).toContain("Request failed: 500");
    expect(html).not.toContain("skeleton-bar");
  });

  it("shows a pending ring until statuses resolve, then dots", () => {
    expect(view({})).toContain("border-gray-700");
    const statuses: Record<string, GitStatus> = { "index.md": "clean", "notes.md": "modified" };
    const html = view({ resolveStatus: (p) => statuses[p] });
    expect(html).toMatch(/bg-red-500/);
    expect(html).toMatch(/bg-emerald-500/);
  });

  it("notes a failed scan without hiding the tree", () => {
    const html = view({ scanFailed: true });
    expect(html).toContain("Git status unavailable");
    expect(html).toContain("00-Inbox");
  });
});

describe("FileBrowserColumnsView: the column chain", () => {
  const DEEP = "06-Weekly/digests/2026-05-02_weekly";

  it("keeps the root column open three levels deep, with the category marked", () => {
    const html = view({ folder: DEEP });
    // Root categories are still listed…
    expect(html).toContain(">00-Inbox<");
    expect(html).toContain(">10-Projects<");
    // …with the open one marked.
    expect(html).toContain('title="06-Weekly" aria-current="true"');
    // The deepest folder's files show.
    expect(html).toContain("weekly");
    expect(html).not.toContain("No subfolders");
    expect(html).not.toContain("Up");
  });

  it("collapses middle ancestors to rails when the row is narrow", () => {
    const html = view({ folder: DEEP, containerWidth: 700 });
    expect(html).toContain('aria-label="Show the 06-Weekly folders"');
    // The root never becomes a rail.
    expect(html).not.toContain('aria-label="Show the AgentVault folders"');
  });

  it("buildChain adds a column only for levels with subfolders", () => {
    const chain = buildChain(TREE, DEEP.split("/"));
    expect(chain.map((c) => c.path)).toEqual(["", "06-Weekly", "06-Weekly/digests"]);
    expect(chain.map((c) => c.selectedName)).toEqual(["06-Weekly", "digests", "2026-05-02_weekly"]);
  });

  it("collapses the middle of a deep breadcrumb into a menu button", () => {
    const deep = folder("a", [folder("a/b", [folder("a/b/c", [folder("a/b/c/d", [folder("a/b/c/d/e", [])])])])]);
    const html = view({ tree: [deep], folder: "a/b/c/d/e" });
    expect(html).toContain('aria-label="2 more folders"');
    expect(html).toContain('aria-current="location"');
  });
});

describe("resolveDotStatus", () => {
  const scan: Record<string, GitStatus> = { "a.md": "untracked" };
  it("is undefined while the scan is pending", () => {
    expect(resolveDotStatus("a.md", {}, null)).toBeUndefined();
  });
  it("uses the scan, and clean for paths the scan doesn't list", () => {
    expect(resolveDotStatus("a.md", {}, scan)).toBe("untracked");
    expect(resolveDotStatus("b.md", {}, scan)).toBe("clean");
  });
  it("prefers a store entry over the scan", () => {
    expect(resolveDotStatus("a.md", { "a.md": "staged-new" }, scan)).toBe("staged-new");
    expect(resolveDotStatus("b.md", { "b.md": "modified" }, null)).toBe("modified");
  });
});
