import { readFileSync } from "node:fs";
import { addNote, drag, drop, expect, importFile, pixel, readStore, saved, test } from "./helpers";

test("restores notes, names, settings and the view after a reload", async ({ page }) => {
  await addNote(page, 500, 350, "Remember me");
  await page.getByRole("button", { name: "Workspace and canvases" }).click();
  await page.getByRole("textbox", { name: "Workspace" }).fill("Studio");
  await page.getByRole("button", { name: "Rename My Canvas" }).click();
  await page.getByRole("textbox", { name: "Canvas name" }).fill("Moodboard");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("radio", { name: "Zoom" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await page.mouse.move(640, 600);
  await page.mouse.wheel(0, -100);
  await saved(page);
  const zoom = await page.getByRole("button", { name: "Reset zoom" }).innerText();
  expect(zoom).not.toContain("100%");
  await page.waitForTimeout(900);
  await page.reload();
  await expect(page.getByTestId("canvas-name")).toHaveText("Moodboard");
  await expect(page.getByText("Studio")).toBeVisible();
  expect(await page.getByRole("button", { name: "Reset zoom" }).innerText()).toBe(zoom);
  expect(await readStore(page, "elements")).toMatchObject([{ text: "Remember me" }]);
});

test("does not lose the last change when the page is left at once", async ({ page }) => {
  for (let i = 0; i < 5; i++) {
    await addNote(page, 300 + i * 120, 350, `Quick ${i}`);
    await page.reload();
    await expect(page.getByTestId("canvas")).toBeVisible();
    expect(await readStore(page, "elements")).toHaveLength(i + 1);
  }
});

test("does not lose the last change when the tab is closed while typing", async ({ context }) => {
  for (let i = 0; i < 6; i++) {
    const tab = await context.newPage();
    await tab.goto("/");
    await expect(tab.getByTestId("canvas")).toBeVisible();
    await tab.keyboard.press("n");
    await tab.mouse.click(300 + i * 20, 350);
    await tab.keyboard.type(`Closing ${i}`);
    await tab.close({ runBeforeUnload: true });
    const check = await context.newPage();
    await check.goto("/manifest.webmanifest");
    await expect
      .poll(async () => (await readStore(check, "elements")).map((e) => e.text))
      .toContain(`Closing ${i}`);
    await check.close();
  }
});

test("shows a failed save, keeps the change and recovers", async ({ page }) => {
  await page.evaluate(() => {
    const w = window as any;
    const put = IDBObjectStore.prototype.put;
    w.broken = true;
    IDBObjectStore.prototype.put = function (...args) {
      if (w.broken) throw new DOMException("No space", "QuotaExceededError");
      return put.apply(this, args as [any]);
    };
  });
  await addNote(page, 500, 350, "Precious");
  await expect(page.getByRole("button", { name: "Save failed" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("storage is full");
  await expect(page.getByText("Saved", { exact: true })).toHaveCount(0);
  await page.evaluate(() => ((window as any).broken = false));
  await page.getByRole("button", { name: "Save failed" }).click();
  await saved(page);
  expect(await readStore(page, "elements")).toMatchObject([{ text: "Precious" }]);
});

test("works fully offline after the first visit", async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await addNote(page, 400, 250, "Written on a plane");
  await drop(page, ["red.png", "clip.mp4"], 640, 520);
  await expect(page.locator("video")).toHaveCount(1);
  await saved(page);
  await page.mouse.click(1200, 120);
  await drag(page, [400, 250], [400, 200]);
  await saved(page);

  // The backup code is loaded on demand, so it has to be available offline too.
  await page.getByRole("button", { name: "Backup" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Backup" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.zip$/);

  await page.reload();
  expect(await readStore(page, "elements")).toHaveLength(3);
  await expect(page.locator("video")).toHaveCount(1);
  // The font is cached as well.
  expect(await page.evaluate(() => document.fonts.check("15px Inter"))).toBe(true);
});

test("only one tab edits at a time, and the other can take over", async ({ page, context }) => {
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.getByText("Open in another tab")).toBeVisible();
  await addNote(page, 500, 350, "Last words");
  await second.getByRole("button", { name: "Use it here" }).click();
  await expect(second.getByTestId("canvas")).toBeVisible();
  await expect(page.getByText("Open in another tab")).toBeVisible();
  expect(await readStore(second, "elements")).toMatchObject([{ text: "Last words" }]);
  await addNote(second, 800, 350, "Second tab");
  await saved(second);
  await page.getByRole("button", { name: "Use it here" }).click();
  await expect(page.getByTestId("canvas")).toBeVisible();
  expect(await readStore(page, "elements")).toHaveLength(2);
});

test("exports a backup and restores it elsewhere", async ({ page, browser }, info) => {
  await addNote(page, 400, 200, "Travels with me");
  await drop(page, ["red.png", "clip.webm"], 640, 520);
  await expect(page.locator("video")).toHaveCount(1);
  await saved(page);
  const original = await readStore(page, "elements");

  await page.getByRole("button", { name: "Backup" }).click();
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Backup" }).click();
  const path = info.outputPath("backup.zip");
  await (await waiting).saveAs(path);

  // Importing into the same workspace adds nothing twice.
  await importFile(page, path);
  await expect(page.getByRole("dialog")).toContainText("1 note, 1 image, 1 video");
  await page.getByRole("button", { name: "Add to workspace" }).click();
  await expect(page.getByRole("status")).toContainText("already here");
  expect(await readStore(page, "elements")).toHaveLength(3);

  // A different browser profile starts empty.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const other = await context.newPage();
  await other.goto("/");
  await importFile(other, path);
  await other.getByRole("button", { name: "Restore" }).click();
  await expect(other.getByRole("status")).toContainText("Restored 3 items");
  expect(await readStore(other, "elements")).toEqual(original);
  await expect(other.locator("video")).toHaveCount(1);

  // Replacing removes what is there, and can be undone.
  await addNote(other, 1000, 200, "Extra");
  await saved(other);
  await importFile(other, path);
  await other.getByRole("button", { name: "Replace workspace" }).click();
  await expect(other.getByRole("dialog")).toHaveCount(0);
  expect(await readStore(other, "elements")).toHaveLength(3);
  await other.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await readStore(other, "elements")).length).toBe(4);
  await saved(other);
  expect(await readStore(other, "elements")).toHaveLength(4);
  await other.reload();
  await expect.poll(async () => (await pixel(other, 460, 520))[0]).toBeGreaterThan(150);
  await context.close();
});

test("refuses a damaged backup and leaves the workspace alone", async ({ page }) => {
  await addNote(page, 500, 350, "Untouched");
  await saved(page);
  await importFile(page, {
    name: "broken.zip", mimeType: "application/zip", buffer: readFileSync("tests/e2e/fixtures/red.png"),
  });
  await expect(page.getByRole("dialog")).toContainText("isn’t a valid ZIP archive");
  await page.getByRole("button", { name: "Close" }).click();
  expect(await readStore(page, "elements")).toMatchObject([{ text: "Untouched" }]);
});
