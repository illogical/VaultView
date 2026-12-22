/// <reference lib="dom" />
import { expect, type Page, test } from "@playwright/test";

// Keyboard shortcuts in a real browser (docs/features/2026-12-22-keyboard-shortcuts.md),
// against the scratch vault e2e/serve.ts builds: root → 00-Inbox, 20-Knowledge
// (→ workflows), e2e. Unit and DOM tests cover the rules; these cover focus,
// the focus ring, routing and key order in Chromium.

const panel = (page: Page) => page.locator("#file-browser");
const focusedTitle = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.title ?? "");
const focusInPanel = (page: Page) =>
  page.evaluate(() => document.getElementById("file-browser")?.contains(document.activeElement) ?? false);

async function openView(page: Page, path = "e2e/staged.md") {
  await page.goto(`/view?path=${encodeURIComponent(path)}`);
  await expect(page.getByText("working text")).toBeVisible();
}

test("Ctrl+B opens the browser with focus on the open file and a visible ring; again closes it", async ({ page }) => {
  await openView(page);
  await expect(panel(page)).toHaveAttribute("aria-hidden", "true");

  await page.keyboard.press("Control+B");
  await expect(panel(page)).toHaveAttribute("aria-hidden", "false");
  await expect.poll(() => focusedTitle(page)).toBe("staged.md");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).toBe("solid");

  await page.keyboard.press("Control+B");
  await expect(panel(page)).toHaveAttribute("aria-hidden", "true");
  expect(await focusInPanel(page)).toBe(false);
});

test("Ctrl+B with the browser open and focus elsewhere moves focus in", async ({ page }) => {
  await openView(page);
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await expect(panel(page)).toHaveAttribute("aria-hidden", "false");
  await page.getByRole("link", { name: "Editor", exact: true }).focus();
  await page.keyboard.press("Control+B");
  await expect.poll(() => focusedTitle(page)).toBe("staged.md");
  await expect(panel(page)).toHaveAttribute("aria-hidden", "false");
});

test("arrows walk the chain and Enter opens a file in the current page type", async ({ page }) => {
  await openView(page);
  await page.keyboard.press("Control+B");
  await expect.poll(() => focusedTitle(page)).toBe("staged.md");

  await page.keyboard.press("ArrowLeft"); // files → root column, on e2e
  await expect.poll(() => focusedTitle(page)).toBe("e2e");
  await page.keyboard.press("ArrowUp"); // opens 20-Knowledge
  await expect.poll(() => focusedTitle(page)).toBe("20-Knowledge");
  await expect(panel(page).getByText("No files here")).toBeVisible();

  await page.keyboard.press("ArrowRight"); // into 20-Knowledge's subfolders, nothing opens
  await expect.poll(() => focusedTitle(page)).toBe("workflows");
  await expect(panel(page).getByText("No files here")).toBeVisible();
  await page.keyboard.press("Enter"); // opens workflows
  await expect(panel(page).getByTitle("2026-01-01_sample-workflow.md")).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await expect.poll(() => focusedTitle(page)).toBe("2026-01-01_sample-workflow.md");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/view\?path=20-Knowledge%2Fworkflows%2F2026-01-01_sample-workflow\.md$/);
  // The panel stays open and keeps focus.
  await expect(panel(page)).toHaveAttribute("aria-hidden", "false");
  expect(await focusInPanel(page)).toBe(true);
});

test("Alt+1/2/3 switch between View, Editor and Diff for the open file", async ({ page }) => {
  await openView(page);
  await page.keyboard.press("Alt+2");
  await expect(page).toHaveURL(/\/editor\?path=e2e%2Fstaged\.md$/);
  await page.keyboard.press("Alt+3");
  await expect(page).toHaveURL(/\/diff\?path=e2e%2Fstaged\.md$/);
  await page.keyboard.press("Alt+1");
  await expect(page).toHaveURL(/\/view\?path=e2e%2Fstaged\.md$/);
});

test("? opens the overlay; Escape closes the overlay first, then the browser", async ({ page }) => {
  await openView(page);
  await page.keyboard.press("Control+B");
  await expect(panel(page)).toHaveAttribute("aria-hidden", "false");
  await expect.poll(() => focusedTitle(page)).toBe("staged.md");

  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(panel(page)).toHaveAttribute("aria-hidden", "false");
  // Focus went back into the browser, where it was.
  expect(await focusInPanel(page)).toBe(true);

  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveAttribute("aria-hidden", "true");
});

test("the bottom bar's ? button opens the overlay", async ({ page }) => {
  await openView(page);
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
});

test("typing in the editor: ? is a character and Tab still indents", async ({ page }) => {
  await page.goto(`/editor?path=${encodeURIComponent("e2e/staged.md")}`);
  const editor = page.getByRole("textbox", { name: "Markdown source" });
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("?");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(editor).toHaveValue(/\?  $/);
  await expect(editor).toBeFocused();
});
