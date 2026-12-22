import type { Page } from "@playwright/test";
import { addNote, drag, expect, frame, readStore, saved, test } from "./helpers";

const items = async (page: Page) => {
  await saved(page);
  return readStore(page, "elements");
};
const press = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Selected items" }).getByRole("button", { name }).click();
const tool = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name }).click();

test("a locked item can't be moved, changed or deleted until it is unlocked", async ({ page }) => {
  await addNote(page, 500, 400, "Stay");
  await press(page, "Lock");
  const [before] = await items(page);
  expect(before).toMatchObject({ locked: true });
  await expect(page.locator("[data-handle]")).toHaveCount(0);

  await drag(page, [500, 400], [800, 500]);
  await page.mouse.click(500, 400);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.mouse.dblclick(500, 400);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.keyboard.press("Delete");
  await expect(page.getByText("Locked items stay")).toBeVisible();
  await page.keyboard.press("Control+x");
  expect(await items(page)).toEqual([before]);

  // Still so after a reload.
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await page.mouse.click(500, 400);
  await press(page, "Unlock");
  await drag(page, [500, 400], [600, 400]);
  const [after] = await items(page);
  expect(after.x).toBe(before.x + 100);
  expect(after.locked).toBeUndefined();
});

test("a locked background lets items on top of it be selected", async ({ page }) => {
  await tool(page, "Shape");
  await drag(page, [250, 150], [1000, 650]);
  await page.keyboard.press("Control+Shift+L");
  await addNote(page, 450, 350, "One");
  await addNote(page, 780, 350, "Two");
  await drag(page, [270, 170], [980, 600]);
  await page.keyboard.press("Delete");
  expect((await items(page)).map((el) => el.type)).toEqual(["shape"]);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("ArrowDown");
  const list = await items(page);
  expect(list.find((el) => el.type === "shape")).toMatchObject({ x: 250, y: 150, locked: true });
  expect(list.filter((el) => el.type === "note").map((el) => el.y)).toEqual([271, 271]);

  // A copy is free, and the menu unlocks the rest.
  await page.mouse.click(270, 170);
  await page.keyboard.press("Control+d");
  expect((await items(page)).filter((el) => el.type === "shape" && el.locked)).toHaveLength(1);
  await page.mouse.click(1150, 700, { button: "right" });
  await page.getByRole("menuitem", { name: "Unlock all" }).click();
  expect((await items(page)).some((el) => el.locked)).toBe(false);
});

test("a frame is locked with everything in it", async ({ page }) => {
  await tool(page, "Frame");
  await drag(page, [250, 150], [900, 600]);
  await addNote(page, 500, 400, "Inside");
  await page.mouse.click(850, 560);
  await press(page, "Lock");
  expect((await items(page)).map((el) => el.locked)).toEqual([true, true]);
  await press(page, "Unlock");
  expect((await items(page)).map((el) => el.locked)).toEqual([undefined, undefined]);
});

test("frames and texts have colours, and tools remember theirs", async ({ page }) => {
  await tool(page, "Frame");
  await page.getByRole("radio", { name: "Rose" }).click();
  await drag(page, [250, 150], [900, 600]);
  await tool(page, "Add text");
  await page.mouse.click(400, 300);
  await page.keyboard.type("Hello");
  await page.keyboard.press("Escape");
  await press(page, "Colour");
  await press(page, "Sage");
  await tool(page, "Add note");
  await page.getByRole("radio", { name: "Sky" }).click();
  await page.mouse.click(700, 400);
  await page.keyboard.type("Blue");
  await page.keyboard.press("Escape");
  await tool(page, "Draw");
  await expect(page.getByRole("radio", { name: "Rose" })).toBeVisible();
  await page.getByRole("radio", { name: "Eraser" }).click();
  await expect(page.getByRole("radio", { name: "Rose" })).toHaveCount(0);
  await page.keyboard.press("v");
  const colors = Object.fromEntries((await items(page)).map((el) => [el.type, el.color]));
  expect(colors).toEqual({ frame: "rose", text: "sage", note: "sky" });
});

test("text is not cut off after a reload", async ({ page }) => {
  await tool(page, "Add text");
  await page.mouse.click(150, 300);
  await page.keyboard.type("Social media changed more than it did in the five years before, and nobody noticed");
  await page.keyboard.press("Escape");
  const before = await frame(page);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await page.mouse.click(300, 300);
  await expect.poll(async () => (await frame(page)).width).toBeCloseTo(before.width, 0);
});
