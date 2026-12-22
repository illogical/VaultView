import { ensureDom, releaseDom } from "./support/dom.js"; // first: the DOM must exist before React DOM loads
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { screen } from "./support/screen.js";
import { useState } from "react";
import { FileBrowserColumnsView } from "../components/doc/FileBrowserColumns.js";
import { ShortcutsOverlayView } from "../components/layout/ShortcutsOverlay.js";
import type { TreeNode } from "../lib/types.js";

// The file browser driven from the keyboard in a DOM
// (docs/features/2026-12-22-keyboard-shortcuts.md). lib/browser-keys.ts has
// the rules; this checks the chain applies them: focus moves, folders and
// files open, and the chain stays one Tab stop.

const file = (path: string): TreeNode => ({ name: path.split("/").at(-1)!, path, type: "file" });
const folder = (path: string, children: TreeNode[]): TreeNode => ({ name: path.split("/").at(-1)!, path, type: "folder", children });

const TREE: TreeNode[] = [
  folder("00-Inbox", [file("00-Inbox/inbox.md")]),
  folder("10-Projects", [
    folder("10-Projects/HomeBase", [file("10-Projects/HomeBase/home.md")]),
    folder("10-Projects/VaultView", [
      folder("10-Projects/VaultView/docs", [file("10-Projects/VaultView/docs/spec.md")]),
      file("10-Projects/VaultView/a.md"),
      file("10-Projects/VaultView/b.md"),
    ]),
  ]),
  folder("99-Archive", []),
];

function Browser({ start, onOpen }: { start: string; onOpen: (path: string) => void }) {
  const [folderPath, setFolder] = useState(start);
  return (
    <div>
      <output data-testid="folder">{folderPath}</output>
      <FileBrowserColumnsView
        tree={TREE}
        error={null}
        scanFailed={false}
        resolveStatus={() => "clean"}
        folder={folderPath}
        onFolderChange={setFolder}
        selectedPath={null}
        onOpenFile={onOpen}
        containerWidth={2400}
      />
    </div>
  );
}

/** A row of the chain (the breadcrumb has buttons with the same titles). */
const row = (title: string) => {
  const el = document.querySelector<HTMLElement>(`[data-pane][title="${title}"]`);
  if (!el) throw new Error(`no row "${title}"`);
  return el;
};
const focused = () => document.activeElement as HTMLElement;
const press = (key: string, init: Partial<KeyboardEventInit> = {}) => {
  act(() => {
    fireEvent.keyDown(focused(), { key, ...init });
  });
};
const openFolder = () => screen.getByTestId("folder").textContent;
const tabStops = (container: HTMLElement) => container.querySelectorAll('[data-pane][tabindex="0"]');

afterEach(() => cleanup());
beforeAll(() => ensureDom());
afterAll(() => releaseDom());

describe("file browser keys", () => {
  it("is one Tab stop: the open folder's row", () => {
    const { container } = render(<Browser start="10-Projects" onOpen={vi.fn()} />);
    const stops = tabStops(container);
    expect(stops).toHaveLength(1);
    expect(stops[0]!.textContent).toContain("10-Projects");
  });

  it("Up/Down open folders as they move, and focus follows", () => {
    render(<Browser start="10-Projects" onOpen={vi.fn()} />);
    act(() => row("10-Projects").focus());
    press("ArrowDown");
    expect(openFolder()).toBe("99-Archive");
    expect(focused().title).toBe("99-Archive");
    press("ArrowUp");
    press("ArrowUp");
    expect(openFolder()).toBe("00-Inbox");
    expect(focused().title).toBe("00-Inbox");
  });

  it("Right and Left move between columns without opening anything", () => {
    render(<Browser start="10-Projects/VaultView" onOpen={vi.fn()} />);
    act(() => row("10-Projects").focus());
    press("ArrowRight");
    expect(focused().title).toBe("VaultView");
    press("ArrowRight");
    expect(focused().title).toBe("docs"); // VaultView's subfolders, nothing open there
    press("ArrowRight");
    expect(focused().title).toBe("a.md"); // VaultView's files
    expect(openFolder()).toBe("10-Projects/VaultView");

    press("ArrowLeft");
    press("ArrowLeft");
    expect(focused().title).toBe("VaultView");
    press("ArrowRight");
    press("ArrowRight");
    expect(focused().title).toBe("a.md");
    expect(openFolder()).toBe("10-Projects/VaultView");
  });

  it("Down in the files moves focus; Enter opens the file", () => {
    const onOpen = vi.fn();
    render(<Browser start="10-Projects/VaultView" onOpen={onOpen} />);
    act(() => row("a.md").focus());
    press("ArrowDown");
    expect(focused().title).toBe("b.md");
    expect(onOpen).not.toHaveBeenCalled();
    press("Enter");
    expect(onOpen).toHaveBeenCalledWith("10-Projects/VaultView/b.md");
    expect(focused().title).toBe("b.md");
  });

  it("Enter on a folder opens it and closes the deeper columns", () => {
    render(<Browser start="10-Projects/VaultView/docs" onOpen={vi.fn()} />);
    act(() => row("10-Projects").focus());
    press("Enter");
    expect(openFolder()).toBe("10-Projects");
    expect(document.querySelector('[data-pane][title="docs"]')).toBeNull();
    expect(focused().title).toBe("10-Projects");
  });

  it("leaves modified keys and other keys alone", () => {
    render(<Browser start="10-Projects" onOpen={vi.fn()} />);
    const start = row("10-Projects");
    act(() => start.focus());
    press("ArrowDown", { altKey: true });
    press("ArrowDown", { shiftKey: true });
    press("a");
    expect(openFolder()).toBe("10-Projects");
    expect(focused()).toBe(start);
  });

  it("a clicked row becomes the cursor", () => {
    render(<Browser start="10-Projects/VaultView" onOpen={vi.fn()} />);
    act(() => row("b.md").focus());
    press("ArrowUp");
    expect(focused().title).toBe("a.md");
  });

  it("takes focus when asked, on the open folder, and says so", () => {
    const onFocusTaken = vi.fn();
    render(
      <FileBrowserColumnsView
        tree={TREE}
        error={null}
        scanFailed={false}
        resolveStatus={() => "clean"}
        folder="10-Projects/HomeBase"
        onFolderChange={vi.fn()}
        selectedPath={null}
        onOpenFile={vi.fn()}
        focusRequested
        onFocusTaken={onFocusTaken}
        containerWidth={2400}
      />,
    );
    expect(focused().title).toBe("HomeBase");
    expect(onFocusTaken).toHaveBeenCalledTimes(1);
  });
});

describe("ShortcutsOverlayView", () => {
  it("lists every group, with Ctrl labels off a Mac and ⌘ on one", () => {
    const { unmount } = render(<ShortcutsOverlayView mac={false} onClose={vi.fn()} />);
    for (const group of ["App", "File browser", "Editor", "Diff"]) expect(screen.getByRole("region", { name: group })).toBeTruthy();
    expect(screen.getAllByText("Ctrl").length).toBeGreaterThan(0);
    expect(screen.queryByText("⌘")).toBeNull();
    unmount();
    render(<ShortcutsOverlayView mac onClose={vi.fn()} />);
    expect(screen.getAllByText("⌘").length).toBeGreaterThan(0);
  });

  it("focuses Close, and Escape closes it without reaching listeners further down", () => {
    const onClose = vi.fn();
    let reachedPanel: boolean | null = null;
    // The browser panel's listener: it skips an Escape that is already prevented.
    const panel = (e: KeyboardEvent) => {
      if (e.key === "Escape") reachedPanel = !e.defaultPrevented;
    };
    document.addEventListener("keydown", panel);
    render(<ShortcutsOverlayView mac={false} onClose={onClose} />);
    expect(focused().textContent).toBe("Close");
    act(() => {
      fireEvent.keyDown(focused(), { key: "Escape" });
    });
    document.removeEventListener("keydown", panel);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(reachedPanel).toBe(false);
  });

  it("gives focus back when it closes", () => {
    const before = document.createElement("button");
    document.body.append(before);
    before.focus();
    const { unmount } = render(<ShortcutsOverlayView mac={false} onClose={vi.fn()} />);
    expect(focused()).not.toBe(before);
    unmount();
    expect(focused()).toBe(before);
    before.remove();
  });
});
