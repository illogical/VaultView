import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FileBrowserColumnsView,
  resolveDotStatus,
  type FileBrowserColumnsViewProps,
} from "../components/doc/FileBrowserColumns.js";
import type { GitStatus, TreeNode } from "../lib/types.js";

// docs/features/2026-12-22-fast-tree-and-hidden-entries.md: the browser must
// never claim the vault is empty while it is still loading.

const noop = () => undefined;
const TREE: TreeNode[] = [
  { name: "00-Inbox", path: "00-Inbox", type: "folder", children: [] },
  { name: "index.md", path: "index.md", type: "file" },
  { name: "notes.md", path: "notes.md", type: "file" },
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
    ...overrides,
  };
  return renderToStaticMarkup(<FileBrowserColumnsView {...props} />);
}

describe("FileBrowserColumnsView", () => {
  it("shows Loading while the tree is null, not empty lists", () => {
    const html = view({ tree: null });
    expect(html).toContain("Loading…");
    expect(html).not.toContain("No files");
    expect(html).not.toContain("No subfolders");
  });

  it("shows only the error when the tree failed to load", () => {
    const html = view({ tree: null, error: "Request failed: 500" });
    expect(html).toContain("Request failed: 500");
    expect(html).not.toContain("Loading…");
    expect(html).not.toContain("No files");
  });

  it("renders the tree with no dots while the status scan is pending", () => {
    const html = view({});
    expect(html).toContain("00-Inbox");
    expect(html).toContain("notes");
    expect(html).not.toContain("Clean");
  });

  it("adds dots once statuses resolve", () => {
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

describe("resolveDotStatus", () => {
  const scan = new Map<string, GitStatus>([["a.md", "untracked"]]);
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
