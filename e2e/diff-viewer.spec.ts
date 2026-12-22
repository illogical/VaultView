/// <reference lib="dom" />
import { expect, type Page, test } from "@playwright/test";

// The diff viewer in a real browser against the scratch vault e2e/serve.ts
// builds (corpus cases from test/setup/diff-fixtures.ts, changed in the working
// tree). Component tests cover the logic; these cover what only a browser has:
// layout, wrapping, scrolling, the page around the viewer.

const rows = (page: Page) => page.locator("[data-kind]");

async function openDiff(page: Page, path: string, mode?: "working" | "staged") {
  await page.goto(`/diff?path=${encodeURIComponent(path)}${mode ? `&mode=${mode}` : ""}`);
  await expect(rows(page).first()).toBeAttached();
}

/** Rows whose left and right cells don't share a top edge and a height (side-by-side only). */
async function misalignedRows(page: Page) {
  return page.evaluate(() => {
    const bad: string[] = [];
    for (const row of document.querySelectorAll<HTMLElement>("[data-kind]")) {
      const left = row.children[1]?.getBoundingClientRect();
      const right = row.children[4]?.getBoundingClientRect();
      if (!left || !right) {
        bad.push(`${row.dataset["old"]}/${row.dataset["new"]}: missing cell`);
        continue;
      }
      if (Math.abs(left.top - right.top) > 0.5 || Math.abs(left.height - right.height) > 0.5) {
        bad.push(`${row.dataset["old"] ?? "-"}/${row.dataset["new"] ?? "-"}: ${left.top},${left.height} vs ${right.top},${right.height}`);
      }
    }
    return bad;
  });
}

test.describe("side by side", () => {
  for (const path of ["e2e/long-line.md", "e2e/delete-and-edit.md", "e2e/insert-above-edit.md", "e2e/code-ts-refactor.ts"]) {
    test(`left and right cells line up: ${path}`, async ({ page }) => {
      await openDiff(page, path);
      expect(await misalignedRows(page)).toEqual([]);
    });
  }

  test("a wrapped long line keeps both sides the same height", async ({ page }) => {
    await openDiff(page, "e2e/long-line.md");
    const modified = rows(page).and(page.locator('[data-kind="modified"]'));
    const height = await modified.evaluate((row) => row.children[1]!.getBoundingClientRect().height);
    const plain = await rows(page)
      .first()
      .evaluate((row) => row.children[1]!.getBoundingClientRect().height);
    expect(height).toBeGreaterThan(plain * 3); // it really wraps
    expect(await misalignedRows(page)).toEqual([]);
  });
});

test("F7 scrolls to each difference in turn", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 420 });
  await openDiff(page, "e2e/scattered-edits.md");
  await page.getByRole("checkbox", { name: "Collapse unchanged" }).uncheck();
  await expect(page.getByText("4 differences")).toBeVisible();

  await page.keyboard.press("F7");
  await expect(page.locator('[data-block-start="1"]')).toBeInViewport();
  await page.keyboard.press("F7");
  await expect(page.locator('[data-block-start="2"]')).toBeInViewport();
  await expect(page.locator('[data-block-start="0"]')).not.toBeInViewport();
  await page.keyboard.press("Shift+F7");
  await expect(page.locator('[data-block-start="1"]')).toBeInViewport();
});

test("a fold opens on click, and the choice to collapse persists", async ({ page }) => {
  await openDiff(page, "e2e/scattered-edits.md");
  const folds = page.locator("button[data-fold]");
  const before = await rows(page).count();
  const fold = folds.first();
  const hidden = Number(await fold.getAttribute("data-fold"));
  await fold.click();
  await expect(rows(page)).toHaveCount(before + hidden);

  await page.getByRole("checkbox", { name: "Collapse unchanged" }).uncheck();
  await page.reload();
  await expect(rows(page).first()).toBeAttached();
  await expect(page.getByRole("checkbox", { name: "Collapse unchanged" })).not.toBeChecked();
  await expect(folds).toHaveCount(0);
});

test("the mode tabs switch between the staged and the working diff", async ({ page }) => {
  await openDiff(page, "e2e/staged.md");
  const diff = page.locator("div.overflow-auto:has([data-kind])");
  await expect(diff).toContainText("staged text");
  await expect(diff).not.toContainText("working text");
  await page.getByRole("link", { name: /^Working/ }).click();
  await expect(diff).toContainText("working text");
  await expect(diff).not.toContainText("staged text");
});

test.describe("screenshots", () => {
  for (const layout of ["Side-by-side", "Unified"] as const) {
    test(`code refactor, ${layout}`, async ({ page }) => {
      await openDiff(page, "e2e/code-ts-refactor.ts");
      await page.getByRole("button", { name: layout }).click();
      await expect(page.locator("div.overflow-auto:has([data-kind])")).toHaveScreenshot(`code-ts-refactor-${layout.toLowerCase()}.png`);
    });
  }
});
