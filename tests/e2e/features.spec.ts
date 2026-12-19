import { readFileSync } from "node:fs";
import { addNote, drag, drop, expect, fixture, frame, importFile, newCanvas, openCanvas, pixel, readStore, saved, test } from "./helpers";

const texts = async (page: Parameters<typeof readStore>[0]) =>
  (await readStore(page, "elements")).map((e) => e.text).sort();

test("several canvases keep their items, views and undo steps apart", async ({ page }) => {
  await addNote(page, 500, 350, "On the first");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.getByRole("button", { name: "Reset zoom" })).toContainText("125%");
  await newCanvas(page);
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas 2");
  await expect(page.getByText("Everything stays on this device.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset zoom" })).toContainText("100%");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await addNote(page, 400, 300, "On the second");
  await saved(page);

  await openCanvas(page, "My Canvas");
  await expect(page.getByRole("button", { name: "Reset zoom" })).toContainText("125%");
  await page.getByRole("button", { name: "Undo" }).click();
  await saved(page);
  expect(await texts(page)).toEqual(["On the second"]);
  await page.getByRole("button", { name: "Redo" }).click();

  await openCanvas(page, "My Canvas 2");
  await page.reload();
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas 2");
  expect(await texts(page)).toEqual(["On the first", "On the second"]);
});

test("deleting a canvas asks first and can be undone", async ({ page }) => {
  await newCanvas(page);
  await addNote(page, 500, 350, "Keep me");
  await saved(page);
  await page.getByRole("button", { name: "Workspace and canvases" }).click();
  await page.getByRole("button", { name: "Delete My Canvas 2" }).click();
  expect(await readStore(page, "canvases")).toHaveLength(2);
  await page.getByRole("button", { name: "Confirm deleting My Canvas 2" }).click();
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas");
  await expect(page.getByRole("status")).toContainText("Deleted “My Canvas 2”");
  expect(await texts(page)).toEqual([]);
  // The last canvas cannot be deleted.
  await expect(page.getByRole("button", { name: "Delete My Canvas" })).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas 2");
  expect(await texts(page)).toEqual(["Keep me"]);
});

test("a workspace from the first version is upgraded without losing anything", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto("/manifest.webmanifest");
  await page.evaluate(async (png) => {
    const blob = new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: "image/png" });
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("kept", 10);
      open.onupgradeneeded = () => {
        const db = open.result;
        db.createObjectStore("elements", { keyPath: "id" }).createIndex("assetId", "assetId");
        db.createObjectStore("assets", { keyPath: "id" });
        db.createObjectStore("settings", { keyPath: "key" });
      };
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction(["elements", "assets", "settings"], "readwrite");
        tx.objectStore("elements").put({ id: "n", type: "note", x: 100, y: 200, width: 240, height: 160, z: 1, text: "Old friend" });
        tx.objectStore("elements").put({ id: "i", type: "image", assetId: "a", x: 500, y: 300, width: 300, height: 200, z: 2 });
        tx.objectStore("assets").put({ id: "a", kind: "image", name: "red.png", mime: "image/png", size: blob.size, width: 600, height: 400, blob });
        tx.objectStore("settings").put({ key: "canvasName", value: "Trip" });
        tx.oncomplete = () => (open.result.close(), resolve());
      };
    });
  }, readFileSync(fixture("red.png")).toString("base64"));
  await page.goto("/");
  await expect(page.getByTestId("canvas-name")).toHaveText("Trip");
  await expect.poll(() => pixel(page, 650, 400)).toEqual([192, 32, 32]);
  await page.mouse.click(200, 260);
  await expect(page.getByTestId("selection")).toBeVisible();
  expect(await readStore(page, "elements")).toHaveLength(2);
  await context.close();
});

test("copy, cut, paste and duplicate", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await drop(page, ["red.png"], 400, 300);
  await expect(page.getByTestId("selection")).toBeVisible();
  await page.keyboard.press("Control+c");
  await page.mouse.move(800, 500);
  await page.keyboard.press("Control+v");
  await expect.poll(() => readStore(page, "elements")).toHaveLength(2);
  const box = await frame(page);
  expect(box.x + box.width / 2).toBeCloseTo(800, 0);
  // The copy shares the stored file.
  expect(await readStore(page, "assets")).toHaveLength(1);

  await page.keyboard.press("Control+d");
  expect((await frame(page)).x - box.x).toBeCloseTo(24, 0);
  await page.keyboard.press("Control+x");
  await newCanvas(page);
  await page.mouse.move(600, 400);
  await page.keyboard.press("Control+v");
  await expect(page.getByTestId("selection")).toBeVisible();
  await saved(page);
  const canvases = (await readStore(page, "elements")).map((e) => e.canvasId);
  expect(canvases).toHaveLength(3);
  expect(new Set(canvases).size).toBe(2);
});

test("pasted text becomes a note, but not while typing", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => navigator.clipboard.writeText("From another app"));
  await page.mouse.move(500, 400);
  await page.keyboard.press("Control+v");
  await saved(page);
  expect(await texts(page)).toEqual(["From another app"]);
  await page.mouse.dblclick(500, 400);
  await page.keyboard.press("Control+v");
  await page.keyboard.press("Escape");
  await saved(page);
  expect(await texts(page)).toEqual(["From another appFrom another app"]);
});

test("dragging the mouse on empty canvas selects what the box touches", async ({ page }) => {
  await addNote(page, 300, 300, "One");
  await addNote(page, 700, 300, "Two");
  await addNote(page, 500, 620, "Three");
  await page.mouse.click(1000, 600);

  await page.mouse.move(160, 120);
  await page.mouse.down();
  await page.mouse.move(400, 260, { steps: 4 });
  await expect(page.getByTestId("box")).toBeVisible();
  // Items react while the box is still being drawn, and are let go again.
  await expect(page.getByRole("toolbar", { name: "Selected items" })).toHaveCount(0);
  const first = await frame(page);
  await page.mouse.move(620, 260, { steps: 4 });
  expect((await frame(page)).width).toBeGreaterThan(first.width + 300);
  await page.mouse.move(400, 260, { steps: 4 });
  expect((await frame(page)).width).toBe(first.width);
  await page.mouse.up();
  await expect(page.getByTestId("box")).toHaveCount(0);
  await expect(page.getByRole("toolbar", { name: "Selected items" })).toBeVisible();

  // Shift adds to the selection. A plain click on empty canvas ends it.
  await page.keyboard.down("Shift");
  await drag(page, [860, 160], [700, 250]);
  await page.keyboard.up("Shift");
  expect((await frame(page)).width).toBeGreaterThan(first.width + 300);
  await page.mouse.click(1000, 600);
  await expect(page.getByTestId("selection")).toHaveCount(0);

  await drag(page, [160, 120], [620, 260]);
  await page.keyboard.press("Delete");
  await saved(page);
  expect(await texts(page)).toEqual(["Three"]);
});

test("moving items snap into line, unless Ctrl is held", async ({ page }) => {
  await addNote(page, 300, 200, "Fixed");
  await addNote(page, 700, 500, "Moving");
  await page.mouse.move(700, 500);
  await page.mouse.down();
  await page.mouse.move(304, 500, { steps: 6 });
  await expect(page.getByTestId("guide").first()).toBeAttached();
  await page.mouse.up();
  await expect(page.getByTestId("guide")).toHaveCount(0);
  const x = async () => {
    await saved(page);
    return (await readStore(page, "elements")).find((e) => e.text === "Moving").x;
  };
  expect(await x()).toBe(180);
  await page.keyboard.down("Control");
  await drag(page, [300, 500], [304, 500]);
  await page.keyboard.up("Control");
  expect(await x()).toBe(184);
});

test("notes change colour and layer", async ({ page }) => {
  await addNote(page, 500, 350, "Back");
  await page.getByRole("button", { name: "Note colour" }).click();
  await page.getByRole("button", { name: "Graphite" }).click();
  await page.mouse.click(1000, 650);
  await expect.poll(() => pixel(page, 600, 400)).toEqual([58, 59, 67]);
  await addNote(page, 540, 380, "Front");
  await expect.poll(async () => (await pixel(page, 600, 410))[0]).toBeGreaterThan(220);
  await page.getByRole("button", { name: "Send to back" }).click();
  await page.mouse.click(1000, 650);
  await expect.poll(() => pixel(page, 600, 410)).toEqual([58, 59, 67]);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await pixel(page, 600, 410))[0]).toBeGreaterThan(220);
});

test("search finds notes on every canvas and goes there", async ({ page }) => {
  await addNote(page, 500, 350, "Buy oat milk for the studio");
  await page.mouse.move(640, 600);
  await page.mouse.wheel(4000, 4000);
  await newCanvas(page);
  await addNote(page, 500, 350, "Something else");
  await page.keyboard.press("Control+f");
  await page.keyboard.type("OAT");
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("option")).toContainText("oat milk");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas");
  await expect.poll(async () => Math.round((await frame(page)).x + (await frame(page)).width / 2)).toBe(640);
});

test("exports the canvas or the selection as an image", async ({ page }) => {
  await drop(page, ["red.png", "clip.webm"], 640, 300);
  await expect(page.locator("video")).toHaveCount(1);
  const exported = async () => {
    const waiting = page.waitForEvent("download");
    await page.getByRole("button", { name: "Backup and export" }).click();
    await page.getByRole("button", { name: "Export as Image" }).click();
    const download = await waiting;
    expect(download.suggestedFilename()).toMatch(/^my-canvas-.*\.png$/);
    const png = readFileSync(await download.path()).toString("base64");
    return page.evaluate(async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const g = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
      g.drawImage(image, 0, 0);
      const at = (x: number, y: number) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)];
      return { width: image.width, height: image.height, corner: at(5, 5), image: at(400, 200), video: at(image.width - 130, 130) };
    }, png);
  };
  await page.mouse.click(1100, 700);
  const all = await exported();
  // 420 + 24 + 320 wide, plus a margin of 48 on each side, in double resolution.
  expect(all).toMatchObject({ width: 1720, height: 752, corner: [32, 33, 39], image: [192, 32, 32] });
  expect(all.video[2]).toBeGreaterThan(120);
  await page.mouse.click(400, 300);
  expect((await exported()).width).toBe(1032);
});

test("fits everything on the screen and lists the shortcuts", async ({ page }) => {
  await addNote(page, 300, 300, "Here");
  await page.mouse.move(640, 600);
  await page.mouse.wheel(3000, 0);
  await addNote(page, 300, 300, "Far away");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Fit to screen" }).click();
  await page.waitForTimeout(400);
  await page.keyboard.press("Control+a");
  const box = await frame(page);
  expect(box.x).toBeGreaterThan(0);
  expect(box.x + box.width).toBeLessThan(1280);
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a backup carries every canvas", async ({ page }, info) => {
  await addNote(page, 500, 350, "A");
  await newCanvas(page);
  await addNote(page, 500, 350, "B");
  await saved(page);
  await page.getByRole("button", { name: "Backup and export" }).click();
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Backup" }).click();
  const path = info.outputPath("all.zip");
  await (await waiting).saveAs(path);
  await page.getByRole("button", { name: "Workspace and canvases" }).click();
  await page.getByRole("button", { name: "Delete My Canvas 2" }).click();
  await page.getByRole("button", { name: "Confirm deleting My Canvas 2" }).click();
  await expect(page.getByRole("status")).toContainText("Deleted");
  await importFile(page, path);
  await expect(page.getByRole("dialog")).toContainText("2 notes on 2 canvases");
  await page.getByRole("button", { name: "Add to workspace" }).click();
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas 2");
  expect(await texts(page)).toEqual(["A", "B"]);
});
