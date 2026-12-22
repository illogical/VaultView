import { ensureDom, releaseDom, scrolledInto } from "./support/dom.js"; // first: the DOM must exist before React DOM loads
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { screen } from "./support/screen.js";
import { DiffView } from "../components/doc/DiffView.js";
import { useAppStore } from "../store/index.js";
import { corpusCase, fileLines, loadDiffCorpus } from "./support/diff-corpus.js";

// DiffView in a DOM, driven with real git diffs from test/fixtures/diffs
// (docs/features/2026-12-22-diff-viewer-test-coverage.md).

const corpus = loadDiffCorpus();

function show(diff: string) {
  return render(<DiffView diff={diff} leftLabel="HEAD" rightLabel="Working tree" />);
}

function setPrefs(prefs: { layout?: "split" | "unified"; collapse?: boolean }) {
  act(() => {
    useAppStore.setState({
      diffLayout: prefs.layout ?? "split",
      diffCollapseUnchanged: prefs.collapse ?? true,
    });
  });
}

const rows = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>("[data-kind]")];
const foldButtons = (container: HTMLElement) => [...container.querySelectorAll<HTMLButtonElement>("button[data-fold]")];
const cellText = (el: Element | undefined) => el?.textContent ?? "";
/** LineText draws an empty line as one space so the row keeps its height. */
const shown = (text: string) => text || " ";

beforeEach(() => {
  scrolledInto.length = 0;
  setPrefs({});
});
afterEach(() => cleanup());
beforeAll(() => ensureDom());
afterAll(() => releaseDom());

describe("DiffView draws both files, line for line, for every corpus case", () => {
  describe.each(corpus.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const oldLines = fileLines(c.oldText);
    const newLines = fileLines(c.newText);

    it("side by side: the left cells are the old file, the right cells the new file", () => {
      setPrefs({ layout: "split", collapse: false });
      const { container } = show(c.full);
      const left: string[] = [];
      const right: string[] = [];
      for (const row of rows(container)) {
        // Cells: [old no, old text, band, new no, new text]
        const cells = [...row.children];
        expect(cells).toHaveLength(5);
        if (row.dataset["old"]) {
          expect(cellText(cells[0])).toBe(row.dataset["old"]);
          left.push(cellText(cells[1]));
        } else {
          expect(cells[1]?.classList.contains("diff-filler")).toBe(true);
        }
        if (row.dataset["new"]) {
          expect(cellText(cells[3])).toBe(row.dataset["new"]);
          right.push(cellText(cells[4]));
        } else {
          expect(cells[4]?.classList.contains("diff-filler")).toBe(true);
        }
      }
      expect(left).toEqual(oldLines.map(shown));
      expect(right).toEqual(newLines.map(shown));
    });

    it("unified: removed + context lines are the old file, added + context the new file", () => {
      setPrefs({ layout: "unified", collapse: false });
      const { container } = show(c.full);
      const all = rows(container);
      const textOf = (r: HTMLElement) => cellText(r.children[3]);
      expect(all.filter((r) => r.dataset["kind"] !== "added").map(textOf)).toEqual(oldLines.map(shown));
      expect(all.filter((r) => r.dataset["kind"] !== "removed").map(textOf)).toEqual(newLines.map(shown));
      for (const r of all) {
        const marker = cellText(r.children[2]);
        expect(marker).toBe(r.dataset["kind"] === "removed" ? "−" : r.dataset["kind"] === "added" ? "+" : "");
      }
    });
  });
});

describe("DiffView toolbar and highlights", () => {
  it("counts the differences", () => {
    show(corpusCase("scattered-edits").full);
    expect(screen.getByText("4 differences")).toBeTruthy();
    cleanup();
    show(corpusCase("long-line").full);
    expect(screen.getByText("1 difference")).toBeTruthy();
  });

  it("highlights only the changed words of a paired line", () => {
    setPrefs({ collapse: false });
    const { container } = show(corpusCase("long-line").full);
    const changed = [...container.querySelectorAll("[data-changed]")].map((e) => e.textContent);
    expect(changed).toEqual(["MIDDLE", "CENTER"]);
  });

  it("draws filler on the short side of a modified block", () => {
    setPrefs({ collapse: false });
    const { container } = show(corpusCase("delete-and-edit").full);
    const modified = rows(container).filter((r) => r.dataset["kind"] === "modified");
    // The dropped lines get filler; the edited line pairs with its revision.
    expect(modified.map((r) => [r.dataset["old"] ?? null, r.dataset["new"] ?? null])).toEqual([
      ["2", null],
      ["3", null],
      ["4", "2"],
    ]);
  });

  it("says so for a binary file and for an empty diff", () => {
    show("diff --git a/i.png b/i.png\nBinary files a/i.png and b/i.png differ\n");
    expect(screen.getByText(/Binary file/)).toBeTruthy();
    cleanup();
    show("");
    expect(screen.getByText("No differences.")).toBeTruthy();
  });
});

describe("DiffView navigation (F7 / Shift+F7)", () => {
  const lastTarget = () => scrolledInto.at(-1)?.getAttribute("data-block-start");

  it("steps through the blocks and wraps both ways", () => {
    show(corpusCase("scattered-edits").full); // 4 blocks
    const press = (shiftKey = false) => act(() => void fireEvent.keyDown(document.body, { key: "F7", shiftKey }));
    press();
    expect(lastTarget()).toBe("1");
    press();
    press();
    expect(lastTarget()).toBe("3");
    press();
    expect(lastTarget()).toBe("0");
    press(true);
    expect(lastTarget()).toBe("3");
  });

  it("the arrow buttons do the same", () => {
    show(corpusCase("scattered-edits").full);
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Previous difference" })));
    expect(lastTarget()).toBe("3");
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Next difference" })));
    expect(lastTarget()).toBe("0");
  });

  it("every block has exactly one anchor in both layouts", () => {
    for (const layout of ["split", "unified"] as const) {
      setPrefs({ layout });
      const { container } = show(corpusCase("scattered-edits").full);
      const anchors = [...container.querySelectorAll("[data-block-start]")].map((e) => e.getAttribute("data-block-start"));
      expect(anchors).toEqual(["0", "1", "2", "3"]);
      cleanup();
    }
  });

  it("ignores F7 while typing in a field", () => {
    show(corpusCase("scattered-edits").full);
    const input = document.createElement("input");
    document.body.append(input);
    const before = scrolledInto.length;
    act(() => void fireEvent.keyDown(input, { key: "F7" }));
    expect(scrolledInto.length).toBe(before);
    input.remove();
  });

  // Found by the Playwright suite: after toggling "Collapse unchanged" the
  // checkbox keeps focus, and F7 did nothing because it was "in an input".
  it("still steps when focus is on the Collapse unchanged checkbox", () => {
    show(corpusCase("scattered-edits").full);
    const checkbox = screen.getByRole("checkbox", { name: "Collapse unchanged" });
    act(() => void fireEvent.keyDown(checkbox, { key: "F7" }));
    expect(lastTarget()).toBe("1");
  });

  it("does nothing when there are no differences", () => {
    show(corpusCase("scattered-edits").full.replace(/^[-+].*$/gm, "").replace(/^@@.*$/gm, "")); // headers only
    act(() => void fireEvent.keyDown(document.body, { key: "F7" }));
    expect(scrolledInto).toHaveLength(0);
  });
});

describe("DiffView folds", () => {
  it("folds long unchanged runs and opens one on click", () => {
    const { container } = show(corpusCase("scattered-edits").full);
    const before = rows(container).length;
    const folds = foldButtons(container);
    expect(folds.length).toBeGreaterThan(0);
    const first = folds[0]!;
    const hidden = Number(first.dataset["fold"]);
    expect(first.textContent).toContain(`${hidden} unchanged lines`);
    act(() => void fireEvent.click(first));
    expect(rows(container).length).toBe(before + hidden);
    expect(foldButtons(container)).toHaveLength(folds.length - 1);
  });

  it("'Collapse unchanged' off shows every line", () => {
    const c = corpusCase("scattered-edits");
    const { container } = show(c.full);
    act(() => void fireEvent.click(screen.getByRole("checkbox", { name: "Collapse unchanged" })));
    expect(foldButtons(container)).toHaveLength(0);
    expect(rows(container).filter((r) => r.dataset["old"]).length).toBe(fileLines(c.oldText).length);
  });

  it("shows lines git left out as a bar that can't be opened", () => {
    const { container } = show(corpusCase("scattered-edits").partial);
    const gaps = [...container.querySelectorAll<HTMLElement>("[data-gap]")];
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps.every((g) => g.tagName === "DIV" && g.textContent?.includes("not in this diff"))).toBe(true);
  });

  it("a new diff starts folded again", () => {
    const a = corpusCase("scattered-edits").full;
    const { container, rerender } = show(a);
    const count = foldButtons(container).length;
    act(() => void fireEvent.click(foldButtons(container)[0]!));
    rerender(<DiffView diff={corpusCase("move-paragraph").full} leftLabel="HEAD" rightLabel="Working tree" />);
    rerender(<DiffView diff={a} leftLabel="HEAD" rightLabel="Working tree" />);
    expect(foldButtons(container)).toHaveLength(count);
  });

  // Regression (plan gap 1): opened folds were keyed by row index, and the
  // two layouts index rows differently, so opening a fold side by side could
  // open an unrelated fold in the unified view.
  it("a fold opened in one layout doesn't open a different fold in the other", () => {
    // 10 paired lines (20 unified lines), 8 context lines (fold X), 2 deleted
    // lines, 12 context lines (fold Y). Side by side, Y's fold starts at row
    // 23; in the unified view, X's fold starts at line 23.
    const body = [
      ...Array.from({ length: 10 }, (_, i) => `-old ${i + 1}`),
      ...Array.from({ length: 10 }, (_, i) => `+new ${i + 1}`),
      ...Array.from({ length: 8 }, (_, i) => ` x ${i + 1}`),
      "-d 1",
      "-d 2",
      ...Array.from({ length: 12 }, (_, i) => ` y ${i + 1}`),
    ];
    const diff = `diff --git a/n.md b/n.md\nindex 1111111..2222222 100644\n--- a/n.md\n+++ b/n.md\n@@ -1,32 +1,30 @@\n${body.join("\n")}\n`;

    const { container } = show(diff);
    const unifiedFolds = () => {
      act(() => void fireEvent.click(screen.getByRole("button", { name: "Unified" })));
      const n = foldButtons(container).map((b) => b.dataset["fold"]);
      act(() => void fireEvent.click(screen.getByRole("button", { name: "Side-by-side" })));
      return n;
    };
    const untouched = unifiedFolds();
    expect(untouched).toEqual(["2", "9"]);

    const y = foldButtons(container).find((b) => b.dataset["fold"] === "9")!;
    act(() => void fireEvent.click(y));
    // X was never opened, so it must still be folded in the unified view.
    expect(unifiedFolds()).toContain("2");
  });
});
