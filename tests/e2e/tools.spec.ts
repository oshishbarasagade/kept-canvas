import type { Page } from "@playwright/test";
import { addNote, drag, drop, expect, fixture, frame, importFile, pixel, readStore, saved, test, tool } from "./helpers";

const items = async (page: Page) => {
  await saved(page);
  return readStore(page, "elements");
};
const only = async (page: Page) => {
  const list = await items(page);
  expect(list).toHaveLength(1);
  return list[0];
};

test("the toolbar has all tools", async ({ page }) => {
  const names = await page
    .getByRole("toolbar", { name: "Tools" })
    .getByRole("button")
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute("aria-label")));
  expect(names).toEqual([
    "Select", "Add note", "Add text", "To-do list", "Emojis", "Table", "Add image", "Add video", "Add audio",
    "Shape", "Arrow", "Draw", "Frame", "Add canvas", "More tools",
  ]);
  await page.getByRole("button", { name: "More tools" }).click();
  for (const name of ["Add link", "Screenshot", "Kanban board", "Countdown", "Money", "Habits and goals", "Voice note", "Open a PDF"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  // Neither the full nor the shortened toolbar reaches the trash below it.
  for (const height of [800, 760, 640]) {
    await page.setViewportSize({ width: 1280, height });
    // The toolbar follows the new height a moment later.
    await expect(async () => {
      const bar = (await page.getByRole("toolbar", { name: "Tools" }).boundingBox())!;
      const trash = (await page.getByRole("button", { name: "Trash" }).boundingBox())!;
      expect(bar.y).toBeGreaterThan(44);
      expect(bar.y + bar.height).toBeLessThan(trash.y);
    }).toPass({ timeout: 3000 });
  }
});

test("low windows move tools into a menu, where they still work", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 420 });
  const bar = (await page.getByRole("toolbar", { name: "Tools" }).boundingBox())!;
  expect(bar.y).toBeGreaterThan(44);
  expect(bar.y + bar.height).toBeLessThan(420);
  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByRole("button", { name: "Frame" }).click();
  await drag(page, [300, 150], [500, 300]);
  expect(await only(page)).toMatchObject({ type: "frame", width: 200, height: 150 });
});

test("shapes: draw, switch kind, resize, colour, undo", async ({ page }) => {
  await tool(page, "Shape");
  await page.getByRole("radio", { name: "Circle" }).click();
  await drag(page, [300, 200], [500, 320]);
  // Back to selecting, with the actions for the new shape.
  await expect(page.getByRole("toolbar", { name: "Selected items" })).toBeVisible();
  expect(await only(page)).toMatchObject({ type: "shape", kind: "ellipse", x: 300, y: 200, width: 200, height: 120 });

  // The corner of the box is not part of a circle.
  await page.mouse.click(1000, 600);
  await page.mouse.click(306, 206);
  await expect(page.getByTestId("selection")).toHaveCount(0);
  await page.mouse.click(400, 260);
  const se = (await page.locator('[data-handle="se"]').boundingBox())!;
  await drag(page, [se.x + 12, se.y + 12], [se.x + 62, se.y + 12]);
  expect(await only(page)).toMatchObject({ width: 250, height: 120 });

  await page.getByRole("button", { name: "Colour" }).click();
  await page.getByRole("button", { name: "Sky" }).click();
  expect(await only(page)).toMatchObject({ color: "sky" });

  // The chosen kind is remembered, and a click alone gives a standard size.
  await page.keyboard.press("r");
  await page.mouse.click(800, 400);
  expect((await items(page)).map((e) => [e.kind, e.width])).toEqual(expect.arrayContaining([["ellipse", 180]]));
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(1);
});

test("arrows stick to items and follow them", async ({ page }) => {
  await addNote(page, 300, 300, "From");
  await addNote(page, 800, 300, "To");
  await tool(page, "Arrow");
  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.mouse.move(800, 300, { steps: 6 });
  await expect(page.getByTestId("target")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId("target")).toHaveCount(0);
  const arrow = async () => (await items(page)).find((e) => e.type === "arrow");
  // From edge to edge: notes are 240 wide, and the gap is 6.
  expect(await arrow()).toMatchObject({ start: { x: 426, y: 300 }, end: { x: 674, y: 300 }, head: true });

  await page.mouse.click(1100, 650);
  await page.keyboard.down("Control");
  await drag(page, [800, 340], [800, 640]);
  await page.keyboard.up("Control");
  expect((await arrow()).end.y).toBeGreaterThan(480);

  // Pulled off by its end, it stays where it is let go.
  const { end } = await arrow();
  await page.mouse.click(1100, 200);
  const { start } = await arrow();
  await page.mouse.click((start.x + end.x) / 2, (start.y + end.y) / 2);
  await drag(page, [end.x, end.y], [1000, 150]);
  const pulled = await arrow();
  expect(pulled.end).toEqual({ x: 1000, y: 150 });
  expect(pulled.endId).toBeUndefined();
  expect(pulled.startId).toBeDefined();
});

test("a line is an arrow without a head, and a click alone makes none", async ({ page }) => {
  await page.keyboard.press("a");
  await page.getByRole("radio", { name: "Line" }).click();
  await page.mouse.click(400, 300);
  expect(await items(page)).toEqual([]);
  await drag(page, [400, 300], [600, 400]);
  expect(await only(page)).toMatchObject({ head: false, start: { x: 400, y: 300 }, end: { x: 600, y: 400 } });
});

test("draw with the pencil, move the drawing, erase it", async ({ page }) => {
  await tool(page, "Draw");
  await page.mouse.move(400, 300);
  await page.mouse.down();
  for (let i = 0; i <= 30; i++) await page.mouse.move(400 + i * 8, 300 + Math.sin(i / 4) * 60);
  await page.mouse.up();
  await drag(page, [400, 500], [640, 520]);
  expect(await items(page)).toHaveLength(2);
  expect((await pixel(page, 400, 300))[0]).toBeGreaterThan(180);

  await page.keyboard.press("v");
  await drag(page, [500, 508], [500, 608]);
  await page.mouse.click(1000, 200);
  expect((await items(page)).some((e) => Math.abs(e.y - 600) < 3)).toBe(true);

  await page.keyboard.press("d");
  await page.getByRole("radio", { name: "Eraser" }).click();
  await drag(page, [520, 150], [520, 450]);
  const left = await only(page);
  expect(left.y).toBeGreaterThan(590);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(2);
});

test("frames carry what is in them, and have a title", async ({ page }) => {
  await addNote(page, 450, 350, "Inside");
  await addNote(page, 1000, 350, "Outside");
  await tool(page, "Frame");
  await drag(page, [300, 220], [700, 520]);
  // The frame is behind the note, so the note can still be selected.
  await page.mouse.click(1150, 650);
  await page.mouse.click(450, 350);
  expect((await frame(page)).width).toBeCloseTo(246, 0);

  await page.mouse.dblclick(320, 206);
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Scene one");
  await page.keyboard.press("Enter");
  await page.keyboard.down("Control");
  await drag(page, [320, 206], [370, 256]);
  await page.keyboard.up("Control");
  const list = await items(page);
  const by = (text: string) => list.find((e) => e.text === text || e.title === text);
  expect(by("Scene one")).toMatchObject({ x: 350, y: 270 });
  expect(by("Inside")).toMatchObject({ x: 380, y: 320 });
  expect(by("Outside")).toMatchObject({ x: 880 });

  // A click into the empty area selects it, dragging there draws a selection box.
  await page.mouse.click(1150, 650);
  await page.mouse.click(720, 540);
  expect((await frame(page)).width).toBeCloseTo(406, 0);
  await page.keyboard.press("Control+d");
  expect(await items(page)).toHaveLength(5);
});

test("to-do lists: write, tick, edit, and keep the ticks", async ({ page }) => {
  await page.keyboard.press("k");
  await page.mouse.click(600, 300);
  await page.keyboard.type("Write hook");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Record a voiceover that is long enough to need a second line");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Publish");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  const el = await only(page);
  expect(el.items.map((i: { text: string }) => i.text)).toHaveLength(3);
  expect(el.width).toBe(260);

  // First box, then the last one, which sits below the task with two lines.
  await page.mouse.click(el.x + 24, el.y + 16 + 13);
  await page.mouse.click(el.x + 24, el.y + el.height - 16 - 13);
  const ticks = async () => (await only(page)).items.map((i: { done: boolean }) => i.done);
  expect(await ticks()).toEqual([true, false, true]);
  await page.keyboard.press("Control+z");
  expect(await ticks()).toEqual([true, false, false]);

  await page.waitForTimeout(450);
  await page.mouse.dblclick(el.x + 150, el.y + 29);
  await page.keyboard.press("Control+Home");
  await page.keyboard.type("Pick a topic");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  expect(await ticks()).toEqual([false, true, false, false]);

  // Wider, the long task needs fewer lines, so the list gets lower.
  const before = await only(page);
  const side = (await page.locator('[data-handle="e"]').boundingBox())!;
  await drag(page, [side.x + 12, side.y + 12], [side.x + 312, side.y + 12]);
  expect((await only(page)).height).toBeLessThan(before.height);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  expect(await ticks()).toEqual([false, true, false, false]);

  // A list without tasks leaves nothing behind.
  await page.keyboard.press("k");
  await page.mouse.click(300, 600);
  await page.keyboard.press("Escape");
  await only(page);
});

test("links: checked, opened, changed, and made from pasted addresses", async ({ page, context }) => {
  await context.route("https://example.com/**", (route) => route.fulfill({ body: "ok", contentType: "text/html" }));
  await tool(page, "Add link");
  await page.mouse.click(600, 300);
  await page.getByLabel("Address").fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Enter a web address");
  await page.getByLabel("Address").fill("example.com/a");
  await page.getByLabel("Title").fill("Example");
  await page.keyboard.press("Enter");
  expect(await only(page)).toMatchObject({ type: "link", url: "https://example.com/a", title: "Example" });

  const opened = context.waitForEvent("page");
  await page.mouse.click(746, 300);
  const tab = await opened;
  expect(tab.url()).toBe("https://example.com/a");
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  await tab.close();

  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Title").fill("Renamed");
  await page.getByRole("button", { name: "Save" }).click();
  expect(await only(page)).toMatchObject({ title: "Renamed" });

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => navigator.clipboard.writeText("https://example.com/pasted"));
  await page.mouse.move(600, 500);
  await page.keyboard.press("Control+v");
  expect((await items(page)).map((e) => e.url)).toContain("https://example.com/pasted");
});

test("audio plays, jumps and stays after a reload", async ({ page }) => {
  const chooser = page.waitForEvent("filechooser");
  await tool(page, "Add audio");
  await (await chooser).setFiles(fixture("tone.wav"));
  await expect(page.getByTestId("selection")).toBeVisible();
  const el = await only(page);
  expect(el).toMatchObject({ type: "audio", name: "tone", width: 300 });
  expect(el.duration).toBeCloseTo(4, 1);

  const before = await pixel(page, el.x + 120, el.y + 49);
  await page.mouse.click(el.x + 36, el.y + 36);
  await expect(page.getByRole("button", { name: "Pause audio" })).toBeVisible();
  // Clicking into the bar jumps ahead.
  await page.mouse.click(el.x + 220, el.y + 49);
  await expect.poll(async () => (await pixel(page, el.x + 120, el.y + 49))[0]).toBeGreaterThan(before[0]! + 100);
  await page.mouse.click(el.x + 36, el.y + 36);
  await expect(page.getByRole("button", { name: "Play audio" })).toBeVisible();
  expect((await only(page)).x).toBe(el.x);

  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await page.mouse.click(el.x + 150, el.y + 20);
  await page.getByRole("button", { name: "Play audio" }).click();
  await expect(page.getByRole("button", { name: "Pause audio" })).toBeVisible();
  await page.keyboard.press("Delete");
  expect(await items(page)).toEqual([]);
});

test("a screenshot becomes an image, and cancelling is fine", async ({ page }) => {
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const g = canvas.getContext("2d")!;
    const w = window as unknown as { stream: MediaStream; calls: number };
    w.calls = 0;
    navigator.mediaDevices.getDisplayMedia = async () => {
      if (w.calls++ === 0) throw new DOMException("No", "NotAllowedError");
      w.stream = canvas.captureStream(30);
      setInterval(() => {
        g.fillStyle = "#20a040";
        g.fillRect(0, 0, 640, 360);
      }, 30);
      return w.stream;
    };
  });
  await tool(page, "Screenshot");
  await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await items(page)).toEqual([]);
  await tool(page, "Screenshot");
  await expect(page.getByTestId("selection")).toBeVisible();
  const el = await only(page);
  expect(el.type).toBe("image");
  expect((await pixel(page, el.x + 50, el.y + 50))[1]).toBeGreaterThan(140);
  // The screen is not shared any longer than needed.
  expect(await page.evaluate(() => (window as unknown as { stream: MediaStream }).stream.active)).toBe(false);
});

test("backups and image export include the new items", async ({ page }, info) => {
  await addNote(page, 300, 250, "A");
  await drop(page, ["tone.wav"], 800, 250);
  await expect(page.getByTestId("selection")).toBeVisible();
  await page.keyboard.press("r");
  await drag(page, [300, 450], [500, 600]);
  await page.keyboard.press("a");
  await drag(page, [300, 300], [400, 500]);
  await page.keyboard.press("d");
  await drag(page, [700, 450], [900, 600]);
  await page.keyboard.press("f");
  await drag(page, [600, 400], [1000, 650]);
  const original = await items(page);
  expect(original).toHaveLength(6);

  const exportAs = async (name: string, file: string) => {
    await page.getByRole("button", { name: "Backup and export" }).click();
    const waiting = page.waitForEvent("download");
    await page.getByRole("button", { name }).click();
    const path = info.outputPath(file);
    await (await waiting).saveAs(path);
    return path;
  };
  await exportAs("Export as Image", "canvas.png");
  const path = await exportAs("Export Backup", "all.zip");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await saved(page);
  await importFile(page, path);
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("status")).toContainText("Restored 6 items");
  expect(await readStore(page, "elements")).toEqual(original);
});
