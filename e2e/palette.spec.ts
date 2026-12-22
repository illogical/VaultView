/// <reference lib="dom" />
import { expect, type Page, test } from "@playwright/test";

// The search palette in a real browser (docs/features/2026-12-22-search-palette-and-usage-ranking.md),
// against the scratch vault and the scratch DATA_DIR that e2e/serve.ts sets up.
// The usage store is shared by every spec on that server, so these run in
// order and reset it first.

test.describe.configure({ mode: "serial" });

const SAMPLE = "00-Inbox/2026-01-01_sample-draft.md";
const WORKFLOW = "20-Knowledge/workflows/2026-01-01_sample-workflow.md";

const palette = (page: Page) => page.locator("#search-palette-input");
const groups = (page: Page) => page.locator('[id^="palette-group-"]').allTextContents();
const panel = (page: Page) => page.locator("#file-browser");

test.beforeEach(async ({ request }) => {
  await request.delete("/api/usage");
});

async function openView(page: Page, path = "e2e/staged.md") {
  await page.goto(`/view?path=${encodeURIComponent(path)}`);
  await expect(page.getByText("working text")).toBeVisible();
}

test("Ctrl+K finds a file and Enter opens it in the current page type", async ({ page }) => {
  await openView(page); // the app, and its key listener, is up
  await page.keyboard.press("Alt+3");
  await expect(page).toHaveURL(`/diff?path=${encodeURIComponent("e2e/staged.md")}`);
  await page.keyboard.press("Control+K");
  await expect(palette(page)).toBeFocused();
  await page.keyboard.type("sample draft");
  await expect(page.locator("[role=option][aria-selected=true]")).toContainText("sample draft");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/diff?path=${encodeURIComponent(SAMPLE)}`);
  await expect(palette(page)).toHaveCount(0);
});

test("Ctrl+P lists files only; > lists commands", async ({ page }) => {
  await openView(page);
  await page.keyboard.press("Control+P");
  await expect(palette(page)).toHaveAttribute("placeholder", "Open a file by name");
  await page.keyboard.type("re");
  await expect.poll(() => groups(page)).not.toContain("Commands");
  await palette(page).fill(">");
  await expect.poll(() => groups(page)).toEqual(["Commands"]);
  await expect(page.locator("[role=option]").first()).toContainText("Toggle the file browser");
});

test("a palette open ranks under Frequent and Recent, and Reset all rankings clears it", async ({ page, request }) => {
  await openView(page);
  await page.keyboard.press("Control+K");
  await page.keyboard.type("sample workflow");
  await expect(page.locator("[role=option][aria-selected=true]")).toContainText("sample workflow");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/view?path=${encodeURIComponent(WORKFLOW)}`);
  await expect.poll(async () => (await (await request.get("/api/usage")).json()).files.map((f: { path: string }) => f.path)).toEqual([WORKFLOW]);

  await page.keyboard.press("Control+K");
  await expect.poll(() => groups(page)).toEqual(expect.arrayContaining(["Frequent", "Recent"]));
  await expect(page.locator("[role=option]").first()).toContainText("sample workflow");
  await expect(page.locator("[role=option]").first()).toContainText("1×");

  await palette(page).fill(">reset all");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await (await request.get("/api/usage")).json()).files).toEqual([]);
  await page.keyboard.press("Control+K");
  await expect.poll(() => groups(page)).not.toContain("Frequent");
});

test("Escape closes the actions menu, then the palette, then the browser", async ({ page }) => {
  await openView(page);
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await expect(panel(page)).toHaveAttribute("aria-hidden", "false");
  await page.keyboard.press("Control+K");
  await page.keyboard.type("sample");
  await expect(page.locator("[role=option][aria-selected=true]")).toBeVisible();
  await page.keyboard.press("Control+K");
  await expect(page.getByRole("menuitem", { name: "Open in Editor" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  await expect(palette(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);
  await expect(panel(page)).toHaveAttribute("aria-hidden", "false");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveAttribute("aria-hidden", "true");
});

test("Ctrl+K in the editor opens the palette and types nothing", async ({ page }) => {
  await page.goto(`/editor?path=${encodeURIComponent(SAMPLE)}`);
  const editor = page.locator("textarea").first();
  await expect(editor).toBeVisible();
  await editor.click();
  const before = await editor.inputValue();
  await page.keyboard.press("Control+K");
  await expect(palette(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  expect(await editor.inputValue()).toBe(before);
});
