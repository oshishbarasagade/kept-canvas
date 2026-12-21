import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { addNote, drop, expect, fixture, readStore, saved, test } from "./helpers";

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
});

const menu = async (page: Page, x: number, y: number, name: string) => {
  await page.mouse.click(x, y, { button: "right" });
  await page.getByRole("menuitem", { name }).click();
};
const added = async (page: Page, file: string) => {
  await drop(page, [file], 400, 300);
  await expect(page.getByTestId("selection")).toBeVisible();
  await page.mouse.click(1000, 700);
};
const count = (page: Page) => expect.poll(async () => (await readStore(page, "elements")).length);

for (const file of ["red.png", "clip.mp4", "clip.webm", "anim.gif"]) {
  test(`${file}: copy and paste with keys and with the menu`, async ({ page }) => {
    await added(page, file);
    await page.mouse.click(400, 300);
    await page.keyboard.press("Control+c");
    await page.waitForTimeout(300);
    await page.mouse.move(800, 300);
    await page.keyboard.press("Control+v");
    await count(page).toBe(2);

    await menu(page, 400, 300, "Copy");
    await page.waitForTimeout(300);
    await page.mouse.click(1000, 700);
    await menu(page, 800, 560, "Paste");
    await count(page).toBe(3);
    await saved(page);
    const els = await readStore(page, "elements");
    expect(new Set(els.map((e) => e.type)).size).toBe(1);
    // All copies show the one original file.
    expect(await readStore(page, "assets")).toHaveLength(1);
  });

  test(`${file}: saves the original file`, async ({ page }) => {
    await added(page, file);
    const waiting = page.waitForEvent("download");
    await menu(page, 400, 300, file.startsWith("clip") ? "Save video" : "Save image");
    const download = await waiting;
    expect(download.suggestedFilename()).toBe(file);
    expect(readFileSync(await download.path()).equals(readFileSync(fixture(file)))).toBe(true);
  });
}

test("a copied image can be pasted into other apps", async ({ page }) => {
  await added(page, "green.jpg");
  await page.mouse.click(400, 300);
  await page.keyboard.press("Control+c");
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        if (!item?.types.includes("image/png")) return null;
        const image = await createImageBitmap(await item.getType("image/png"));
        return [image.width, image.height];
      }),
    )
    .toEqual([500, 500]);
  // Back from another window, the picture itself is pasted.
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.mouse.move(900, 300);
  await page.keyboard.press("Control+v");
  await count(page).toBe(2);
  expect(await readStore(page, "assets")).toHaveLength(2);
});

test("the menu pastes text, and copying text elsewhere replaces copied items", async ({ page }) => {
  await addNote(page, 400, 300, "From a note");
  await page.keyboard.press("Control+c");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.evaluate(() => navigator.clipboard.writeText("From a website"));
  await menu(page, 800, 300, "Paste");
  await count(page).toBe(2);
  expect((await readStore(page, "elements")).map((e) => e.text).sort()).toEqual(["From a note", "From a website"]);
});

test("saves several files with one shortcut", async ({ page }) => {
  await drop(page, ["red.png", "clip.webm", "tone.wav"], 640, 300);
  await expect(page.getByRole("button", { name: "Save 3 files" })).toBeVisible();
  const names: string[] = [];
  page.on("download", (d) => names.push(d.suggestedFilename()));
  await page.keyboard.press("Control+s");
  await expect.poll(() => names.sort()).toEqual(["clip.webm", "red.png", "tone.wav"]);
});

test("the menu selects, cuts, orders, stays on screen and closes", async ({ page }) => {
  await addNote(page, 400, 300, "One");
  await addNote(page, 800, 300, "Two");
  await page.mouse.click(1000, 700);
  await page.mouse.click(400, 300, { button: "right" });
  await expect(page.getByTestId("selection")).toBeVisible();
  // Nothing to save for a note.
  await expect(page.getByRole("menuitem", { name: /Save/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  await menu(page, 400, 300, "Cut");
  await count(page).toBe(1);
  await menu(page, 300, 600, "Paste");
  await count(page).toBe(2);

  await page.mouse.click(1270, 640, { button: "right" });
  const box = (await page.getByRole("menu").boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Delete");
  await count(page).toBe(0);
});
