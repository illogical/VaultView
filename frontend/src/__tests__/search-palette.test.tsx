import { ensureDom, releaseDom } from "./support/dom.js"; // first: the DOM must exist before React DOM loads
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { screen } from "./support/screen.js";
import { SearchPalette, clearPreviewCache } from "../components/layout/SearchPalette.js";
import { DAY_MS, applyEvent } from "../lib/frecency.js";
import type { TreeNode } from "../lib/types.js";
import { useAppStore } from "../store/index.js";

// The search palette in a DOM (docs/features/2026-12-22-search-palette-and-usage-ranking.md).
// lib/palette-model.ts has the rules; this checks the dialog applies them:
// focus, keys, opening, the actions menu and the Escape order.

const NOW = Date.now();
const file = (path: string, ageDays = 30): TreeNode => ({
  name: path.split("/").at(-1)!,
  path,
  type: "file",
  mtimeMs: NOW - ageDays * DAY_MS,
});
const folder = (path: string, children: TreeNode[]): TreeNode => ({ name: path.split("/").at(-1)!, path, type: "folder", children });

const TREE: TreeNode[] = [
  folder("00-Inbox", [file("00-Inbox/2026-12-20_plan-draft.md", 1)]),
  folder("10-Projects", [folder("10-Projects/VaultView", [file("10-Projects/VaultView/plan.md")])]),
  folder("99-Archive", [file("99-Archive/plan.md")]),
];

const INITIAL = useAppStore.getState();
const realFetch = globalThis.fetch;
let requests: string[] = [];

function Where() {
  const loc = useLocation();
  return (
    <output data-testid="where" data-via={(loc.state as { via?: string } | null)?.via ?? ""}>
      {loc.pathname + loc.search}
    </output>
  );
}

function renderPalette(start = "/view") {
  return render(
    <MemoryRouter initialEntries={[start]}>
      <button type="button">before</button>
      <Where />
      <SearchPalette />
    </MemoryRouter>,
  );
}

const input = () => document.getElementById("search-palette-input") as HTMLInputElement;
const options = () => [...document.querySelectorAll<HTMLElement>("[role=option]")];
const selectedText = () => document.querySelector("[role=option][aria-selected=true]")?.textContent ?? "";
const groups = () => [...document.querySelectorAll('[id^="palette-group-"]')].map((g) => g.textContent);
const where = () => screen.getByTestId("where");
const type = (text: string) => act(() => void fireEvent.change(input(), { target: { value: text } }));
const key = (k: string, init: Partial<KeyboardEventInit> = {}) =>
  act(() => void fireEvent.keyDown(document.activeElement ?? document.body, { key: k, ...init }));

beforeAll(() => ensureDom());
afterAll(() => releaseDom());

beforeEach(() => {
  requests = [];
  clearPreviewCache();
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push(`${init?.method ?? "GET"} ${url}`);
    if (url.startsWith("/api/vault/file")) {
      return new Response(
        JSON.stringify({ path: "x", frontmatter: { tags: ["Plan", "UI"], status: "draft" }, body: "# Heading\nFirst line", gitStatus: "clean", mtimeMs: 1, content: "" }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ reset: 0 }), { status: 200 });
  }) as typeof fetch;
  useAppStore.setState(INITIAL, true);
  useAppStore.setState({
    browserTree: TREE,
    browserScan: { "10-Projects/VaultView/plan.md": "modified" },
    browserFetchedAt: Date.now(),
    usageFetchedAt: Date.now(),
    usage: { "10-Projects/VaultView/plan.md": applyEvent(undefined, "10-Projects/VaultView/plan.md", "view", NOW - 60_000) },
    paletteOpen: true,
    paletteMode: "all",
  });
});

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  // The store is shared by every test file in the process: leave it as found.
  useAppStore.setState(INITIAL, true);
});

describe("search palette", () => {
  it("opens on the empty state with the input focused", () => {
    renderPalette();
    expect(document.activeElement).toBe(input());
    expect(groups()).toEqual(["Frequent", "Recent", "Changed this week"]);
    expect(options()[0]!.textContent).toContain("plan");
    expect(options()[0]!.textContent).toContain("1×");
  });

  it("filters, highlights, and puts 99-Archive last", () => {
    renderPalette();
    type("plan");
    expect(groups()).toEqual(["10-Projects", "00-Inbox", "99-Archive"]);
    expect(document.querySelector("mark")?.textContent).toBe("plan");
    // The git dot shows for the modified file.
    expect(options()[0]!.textContent).toContain("Modified");
  });

  it("↓ then Enter opens in the current page type, marked as a palette open", () => {
    renderPalette("/diff?path=a.md");
    type("plan");
    key("ArrowDown");
    expect(selectedText()).toContain("plan draft");
    key("Enter");
    expect(where().textContent).toBe(`/diff?path=${encodeURIComponent("00-Inbox/2026-12-20_plan-draft.md")}`);
    expect(where().dataset["via"]).toBe("palette");
    expect(useAppStore.getState().paletteOpen).toBe(false);
  });

  it("Ctrl+Enter opens in the Editor; Shift+Enter reveals in the browser", () => {
    renderPalette();
    type("plan");
    key("Enter", { ctrlKey: true });
    expect(where().textContent).toBe(`/editor?path=${encodeURIComponent("10-Projects/VaultView/plan.md")}`);

    act(() => useAppStore.setState({ paletteOpen: true }));
    type("draft");
    key("Enter", { shiftKey: true });
    expect(useAppStore.getState()).toMatchObject({ browserOpen: true, browserFolder: "00-Inbox", browserFocusPending: true });
    expect(where().textContent).toBe(`/editor?path=${encodeURIComponent("10-Projects/VaultView/plan.md")}`);
  });

  it("↑ wraps to the last result", () => {
    renderPalette();
    type("plan");
    key("ArrowUp");
    expect(options().at(-1)!.getAttribute("aria-selected")).toBe("true");
  });

  it("Escape closes the actions menu, then the palette, and is never seen as unhandled", () => {
    let unhandled = 0;
    const panel = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) unhandled++;
    };
    document.addEventListener("keydown", panel);
    try {
      renderPalette();
      type("plan");
      key("k", { ctrlKey: true });
      expect([...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent)).toEqual([
        "Open",
        "Open in Editor",
        "Reveal in file browser",
        "Copy path",
        "Reset ranking for this file",
      ]);
      key("Escape");
      expect(document.querySelectorAll("[role=menuitem]")).toHaveLength(0);
      expect(input()).not.toBeNull();
      key("Escape");
      expect(useAppStore.getState().paletteOpen).toBe(false);
      expect(unhandled).toBe(0);
    } finally {
      document.removeEventListener("keydown", panel);
    }
  });

  it("the actions menu resets one file's ranking", async () => {
    renderPalette();
    type("plan");
    key("k", { ctrlKey: true });
    key("ArrowUp"); // wraps to the last action
    key("Enter");
    await act(async () => {});
    expect(useAppStore.getState().usage["10-Projects/VaultView/plan.md"]).toBeUndefined();
    expect(requests).toContain(`DELETE /api/usage?path=${encodeURIComponent("10-Projects/VaultView/plan.md")}`);
  });

  it("gives focus back where it was", () => {
    useAppStore.setState({ paletteOpen: false });
    renderPalette();
    const opener = screen.getByText("before");
    opener.focus();
    act(() => useAppStore.setState({ paletteOpen: true }));
    expect(document.activeElement).toBe(input());
    key("Escape");
    expect(document.activeElement).toBe(opener);
  });

  it("> lists commands; Enter runs one", async () => {
    renderPalette();
    type(">reset");
    expect(groups()).toEqual(["Commands"]);
    expect(selectedText()).toContain("Reset all rankings");
    key("Enter");
    await act(async () => {});
    expect(useAppStore.getState().usage).toEqual({});
    expect(requests).toContain("DELETE /api/usage");
  });

  it("files-only mode shows no commands", () => {
    act(() => useAppStore.setState({ paletteMode: "files" }));
    renderPalette();
    type("go");
    expect(groups()).not.toContain("Commands");
    expect(input().placeholder).toBe("Open a file by name");
  });

  it("the preview loads after a short pause and shows tags, status and the first lines", async () => {
    renderPalette();
    type("plan");
    expect(screen.getByTestId("preview-text").textContent).toBe("…");
    await act(() => new Promise((r) => setTimeout(r, 250)));
    expect(screen.getByLabelText("Tags").textContent).toBe("PlanUI");
    expect(screen.getByLabelText("Preview").textContent).toContain("Markdowndraft");
    expect(screen.getByTestId("preview-text").textContent).toBe("# Heading\nFirst line");
    expect(screen.getByText(/Opened 1× in 30 days/)).toBeTruthy();
    expect(requests.filter((r) => r.startsWith("GET /api/vault/file"))).toHaveLength(1);
  });
});
