import { addNote, drag, drop, expect, frame, pixel, readStore, saved, test } from "./helpers";

test("notes can be created, edited, moved, resized and deleted", async ({ page }) => {
  await addNote(page, 500, 350, "First idea");
  const box = await frame(page);
  await drag(page, [500, 350], [700, 450]);
  const moved = await frame(page);
  expect(moved.x - box.x).toBeCloseTo(200, 0);
  expect(moved.y - box.y).toBeCloseTo(100, 0);

  const se = (await page.locator('[data-handle="se"]').boundingBox())!;
  await drag(page, [se.x + se.width / 2, se.y + se.height / 2], [se.x + se.width / 2 + 80, se.y + se.height / 2 + 40]);
  const resized = await frame(page);
  expect(resized.width - moved.width).toBeCloseTo(80, 0);
  expect(resized.height - moved.height).toBeCloseTo(40, 0);

  await page.mouse.dblclick(700, 450);
  await page.keyboard.type(" and more");
  await page.mouse.click(300, 700);
  await saved(page);
  expect(await readStore(page, "elements")).toMatchObject([{ type: "note", text: "First idea and more", width: 320, height: 200 }]);

  await page.mouse.click(700, 450);
  await page.getByRole("button", { name: "Delete" }).click();
  await saved(page);
  expect(await readStore(page, "elements")).toEqual([]);
});

test("a note grows with its text", async ({ page }) => {
  await addNote(page, 500, 350, "A long thought that keeps going. ".repeat(14));
  expect((await frame(page)).height).toBeGreaterThan(250);
});

test("text keeps its line breaks and scales with its corner", async ({ page }) => {
  await page.keyboard.press("t");
  await page.mouse.click(400, 300);
  await page.keyboard.type("Title");
  await page.keyboard.press("Enter");
  await page.keyboard.type("second line");
  await page.keyboard.press("Escape");
  const before = await frame(page);
  const se = (await page.locator('[data-handle="se"]').boundingBox())!;
  await drag(page, [se.x + se.width / 2, se.y + se.height / 2], [se.x + 12 + before.width, se.y + 12 + before.height]);
  await saved(page);
  const [el] = await readStore(page, "elements");
  expect(el.text).toBe("Title\nsecond line");
  expect(el.fontSize).toBeGreaterThan(40);
});

test("images keep their aspect ratio", async ({ page }) => {
  await drop(page, ["red.png"]);
  await expect(page.getByTestId("selection")).toBeVisible();
  const nw = (await page.locator('[data-handle="nw"]').boundingBox())!;
  await drag(page, [nw.x + 12, nw.y + 12], [nw.x - 100, nw.y + 10]);
  await saved(page);
  const [el] = await readStore(page, "elements");
  expect(el.width / el.height).toBeCloseTo(1.5, 5);
  expect(el.width).not.toBe(420);
});

test("panning and zooming never change element positions", async ({ page }) => {
  await addNote(page, 500, 350, "Anchor");
  await page.mouse.move(500, 350);
  const before = await frame(page);

  await page.mouse.wheel(120, 80);
  await expect.poll(async () => (await frame(page)).x).toBeCloseTo(before.x - 120, 0);
  await page.mouse.wheel(-120, -80);

  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await frame(page)).width).toBeGreaterThan(before.width * 1.2);
  // The point under the pointer stays where it is: here, the centre of the note.
  const zoomed = await frame(page);
  expect(zoomed.x + zoomed.width / 2).toBeCloseTo(500, 0);
  expect(zoomed.y + zoomed.height / 2).toBeCloseTo(350, 0);

  await page.getByRole("button", { name: "Reset zoom" }).click();
  await expect(page.getByRole("button", { name: "Reset zoom" })).toContainText("100%");
  await page.mouse.move(900, 650);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(800, 600, { steps: 4 });
  await page.mouse.up({ button: "middle" });
  await saved(page);
  expect(await readStore(page, "elements")).toMatchObject([{ x: 380, y: 270 }]);
});

test("zoom buttons, space to pan, and finding the way back", async ({ page }) => {
  await addNote(page, 500, 350, "Here");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.getByRole("button", { name: "Reset zoom" })).toContainText("125%");
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect(page.getByRole("button", { name: "Reset zoom" })).toContainText("100%");

  const before = await frame(page);
  await page.keyboard.down(" ");
  await drag(page, [500, 350], [560, 350]);
  await page.keyboard.up(" ");
  expect((await frame(page)).x - before.x).toBeCloseTo(60, 0);

  await page.mouse.move(600, 600);
  await page.mouse.wheel(9000, 9000);
  await page.getByRole("button", { name: "Reset zoom" }).click();
  await expect.poll(async () => (await frame(page)).x).toBeGreaterThan(0);
  expect((await frame(page)).x).toBeLessThan(1280);
});

test("several elements move together and undo brings them back", async ({ page }) => {
  await addNote(page, 300, 300, "One");
  await addNote(page, 700, 300, "Two");
  await page.keyboard.down("Shift");
  await page.mouse.click(300, 300);
  await page.keyboard.up("Shift");
  await drag(page, [300, 300], [350, 420]);
  await saved(page);
  const xs = async () => (await readStore(page, "elements")).map((e) => e.x).sort((a, b) => a - b);
  expect(await xs()).toEqual([230, 630]);
  await page.getByRole("button", { name: "Undo" }).click();
  await saved(page);
  expect(await xs()).toEqual([180, 580]);
  await page.keyboard.press("Control+Shift+Z");
  await saved(page);
  expect(await xs()).toEqual([230, 630]);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await saved(page);
  expect(await readStore(page, "elements")).toHaveLength(0);
});

test("a note in front of a video covers it, a video in front of a note covers the note", async ({ page }) => {
  await drop(page, ["clip.webm"], 640, 400);
  await expect(page.locator("video")).toHaveCount(1);
  await page.mouse.click(200, 700);
  await addNote(page, 640, 400, "");
  await page.mouse.click(200, 700);
  expect((await pixel(page, 700, 440))[0]).toBeGreaterThan(220);
  await page.mouse.click(495, 400);
  await page.getByRole("button", { name: "Bring to front" }).click();
  await page.mouse.click(200, 700);
  await expect.poll(async () => (await pixel(page, 700, 440))[0]).toBeLessThan(80);
});

test("touch: two fingers zoom, a second tap edits", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 780 }, isMobile: true });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Add note" }).tap();
  await page.touchscreen.tap(220, 300);
  await expect(page.getByRole("textbox")).toBeFocused();
  await page.keyboard.type("Mobile");
  await page.touchscreen.tap(220, 650);
  await page.touchscreen.tap(220, 300);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.waitForTimeout(450);
  await page.touchscreen.tap(220, 300);
  await expect(page.getByRole("textbox")).toBeFocused();
  await page.touchscreen.tap(220, 650);

  const client = await context.newCDPSession(page);
  const touch = (type: string, gap: number) =>
    client.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: type === "touchEnd" ? [] : [{ x: 220 - gap, y: 500, id: 1 }, { x: 220 + gap, y: 500, id: 2 }],
    });
  await touch("touchStart", 40);
  for (let gap = 45; gap <= 80; gap += 5) await touch("touchMove", gap);
  await touch("touchEnd", 0);
  await expect(page.getByRole("button", { name: "Reset zoom" })).toContainText("200%");
  // Nothing runs off a narrow screen.
  const overflow = await page.evaluate(() => [...document.querySelectorAll("header button")].some((b) => b.getBoundingClientRect().right > innerWidth));
  expect(overflow).toBe(false);
  await context.close();
});
