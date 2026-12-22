import type { Page } from "@playwright/test";
import { addNote, drag, drop, expect, importFile, newCanvas, readStore, saved, test, tool } from "./helpers";

const panel = (page: Page) => page.getByRole("region", { name: "Unsorted" });
const cards = (page: Page) => page.getByTestId("unsorted-item");
const openPanel = (page: Page) => page.getByRole("button", { name: /^Unsorted/ }).click();
const write = async (page: Page, text: string) => {
  await page.getByLabel("Write a note or paste a link").fill(text);
  await page.keyboard.press("Enter");
};
const items = async (page: Page) => {
  await saved(page);
  return readStore(page, "elements");
};
const middle = async (page: Page, i = 0): Promise<[number, number]> => {
  const box = (await cards(page).nth(i).boundingBox())!;
  return [box.x + 20, box.y + box.height / 2];
};

test("notes, links and files wait in the panel and survive a reload", async ({ page }) => {
  await openPanel(page);
  await write(page, "Call the baker");
  await write(page, "https://example.com/cake");
  await drop(page, ["red.png"], 1150, 200);
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).nth(1)).toContainText("example.com");
  await expect(cards(page).nth(0).locator("img")).toBeVisible();
  expect((await items(page)).map((el) => el.canvasId)).toEqual(["unsorted", "unsorted", "unsorted"]);

  await page.reload();
  await expect(page.getByRole("button", { name: "Unsorted, 3" })).toBeVisible();
  await openPanel(page);
  await expect(cards(page).nth(2)).toHaveText("Call the baker");
  // It is a panel, not a canvas.
  await page.getByRole("button", { name: "Workspace and canvases" }).click();
  await expect(page.getByRole("button", { name: "New canvas" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rename Unsorted" })).toHaveCount(0);
});

test("dragging puts an item on the open canvas, and undo brings it back", async ({ page }) => {
  await openPanel(page);
  await write(page, "Take me");
  await newCanvas(page);
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas 2");
  await drag(page, await middle(page), [600, 400]);
  await expect(cards(page)).toHaveCount(0);
  const [placed] = await items(page);
  expect(placed.canvasId).not.toBe("unsorted");
  expect([placed.x + placed.width / 2, placed.y + placed.height / 2]).toEqual([600, 400]);

  await page.keyboard.press("Control+z");
  await expect(cards(page)).toHaveCount(1);
  expect(await items(page)).toMatchObject([{ canvasId: "unsorted", text: "Take me" }]);
  await page.keyboard.press("Control+Shift+z");
  await expect(cards(page)).toHaveCount(0);
  expect(await items(page)).toHaveLength(1);

  // Let go over the panel, nothing happens.
  await page.keyboard.press("Control+z");
  const from = await middle(page);
  await drag(page, from, [from[0] + 60, from[1] + 10]);
  await expect(cards(page)).toHaveCount(1);
});

test("items go from the canvas to the panel by button and by dragging", async ({ page }) => {
  await addNote(page, 400, 300, "One");
  await page.getByRole("button", { name: "Move to Unsorted" }).click();
  await expect(cards(page)).toHaveText(["One"]);
  await addNote(page, 500, 400, "Two");
  const before = (await items(page)).find((el) => el.text === "Two");
  const box = (await panel(page).boundingBox())!;
  await drag(page, [420, 340], [box.x + 100, box.y + 80]);
  await expect(cards(page)).toHaveText(["Two", "One"]);
  // The note was dragged over there, but undo knows where it was.
  await page.keyboard.press("Control+z");
  await expect(cards(page)).toHaveText(["One"]);
  expect((await items(page)).find((el) => el.text === "Two")).toEqual(before);

  // Shapes only make sense on a canvas.
  await tool(page, "Shape");
  await drag(page, [250, 500], [400, 600]);
  await expect(page.getByRole("button", { name: "Duplicate" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Move to Unsorted" })).toHaveCount(0);
});

test("the buttons on a card place and delete it, and the trash gives it back", async ({ page }) => {
  await openPanel(page);
  await write(page, "Keep");
  await write(page, "Drop");
  await page.getByRole("button", { name: "Delete Drop" }).click();
  await expect(cards(page)).toHaveText(["Keep"]);
  await page.getByRole("button", { name: "Trash" }).click();
  await expect(page.getByRole("dialog", { name: "Trash" })).toContainText("Unsorted");
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(cards(page)).toHaveText(["Drop", "Keep"]);
  expect(await readStore(page, "trash")).toEqual([]);

  await page.getByRole("button", { name: "Delete Drop" }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).last().click();
  await expect(cards(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Place Keep on the canvas" }).click();
  await page.getByRole("button", { name: "Place Drop on the canvas" }).click();
  await expect(cards(page)).toHaveCount(0);
  const [a, b] = await items(page);
  expect(a.x).not.toBe(b.x);
});

test("search and backups include the panel", async ({ page }) => {
  await openPanel(page);
  await write(page, "Hidden treasure");
  await page.getByRole("button", { name: "Close Unsorted" }).click();
  await page.keyboard.press("Control+f");
  await page.keyboard.type("treasure");
  await expect(page.getByRole("option")).toContainText("Unsorted");
  await page.keyboard.press("Enter");
  await expect(cards(page)).toHaveText(["Hidden treasure"]);

  await saved(page);
  await page.getByRole("button", { name: "Backup and export" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Backup" }).click();
  const file = await (await download).path();
  await page.getByRole("button", { name: "Delete Hidden treasure" }).click();
  await saved(page);
  await importFile(page, { name: "kept.zip", mimeType: "application/zip", buffer: (await import("node:fs")).readFileSync(file) });
  await page.getByRole("button", { name: /^Restore/ }).click();
  await expect(cards(page)).toHaveText(["Hidden treasure"]);
  await expect(page.getByTestId("canvas-name")).toHaveText("My Canvas");
});

test("a link moved while its preview is loading still gets it", async ({ page }) => {
  let answer = () => {};
  const ready = new Promise<void>((resolve) => (answer = resolve));
  await page.context().route("**/api/preview", async (route) => {
    await ready;
    await route.fulfill({ json: { title: "A good cake" } });
  });
  await openPanel(page);
  await write(page, "https://example.com/cake");
  await drag(page, await middle(page), [500, 400]);
  answer();
  await expect.poll(async () => (await items(page))[0].preview?.title).toBe("A good cake");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("button", { name: "Move to Unsorted" }).click();
  await expect(cards(page)).toContainText("A good cake");
});
