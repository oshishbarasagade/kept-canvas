import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { addNote, drag, expect, fixture, frame, newCanvas, openCanvas, pixel, readStore, saved, test } from "./helpers";

const items = async (page: Page) => {
  await saved(page);
  return readStore(page, "elements");
};
const only = async (page: Page) => (await items(page))[0];
const bar = (page: Page) => page.getByRole("toolbar", { name: "Selected items" });
const press = (page: Page, name: string) => bar(page).getByRole("button", { name }).click();
const tool = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name }).click();

const SITE = {
  title: "A page about canvases",
  description: "Everything there is to know about them.",
  image: { mime: "image/png", data: readFileSync(fixture("red.png")).toString("base64") },
  icon: { mime: "image/png", data: readFileSync(fixture("red.png")).toString("base64") },
};
const answer = (page: Page, json: object) =>
  page.context().route("**/api/preview", (route) => route.fulfill({ json }));

async function paste(page: Page, text: string, x = 600, y = 400) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.mouse.move(x, y);
  await page.keyboard.press("Control+v");
}

test("line, fill, opacity and an own colour, each undone in one step", async ({ page }) => {
  await tool(page, "Shape");
  await page.getByRole("radio", { name: "Thick" }).click();
  await drag(page, [400, 300], [700, 500]);
  expect(await only(page)).toMatchObject({ stroke: 8 });
  await press(page, "Colour");
  await page.getByLabel("Custom colour").fill("#ff0000");
  expect(await only(page)).toMatchObject({ color: "#ff0000" });
  expect((await pixel(page, 400, 400))[0]).toBeGreaterThan(230);

  const fill = page.getByRole("slider", { name: "Fill" });
  await fill.fill("100");
  await expect.poll(() => pixel(page, 550, 400)).toEqual([255, 0, 0]);
  const opacity = page.getByRole("slider", { name: "Opacity" });
  const track = (await opacity.boundingBox())!;
  await drag(page, [track.x + track.width - 8, track.y + track.height / 2], [track.x + track.width / 2, track.y + track.height / 2]);
  const faded = await only(page);
  expect(faded.opacity).toBeGreaterThan(0.4);
  expect(faded.opacity).toBeLessThan(0.65);
  expect((await pixel(page, 550, 400))[0]).toBeLessThan(200);

  // Shortcuts work although a slider has the focus.
  await page.keyboard.press("Control+z");
  expect(await only(page)).not.toHaveProperty("opacity");
  await page.keyboard.press("Control+z");
  expect(await only(page)).not.toHaveProperty("fill");
  await page.keyboard.press("Control+z");
  expect(await only(page)).not.toHaveProperty("color");
  await page.keyboard.press("Control+Shift+z");
  expect(await only(page)).toMatchObject({ color: "#ff0000" });
});

test("a pasted link becomes a card with picture, title and text", async ({ page }) => {
  await answer(page, SITE);
  await paste(page, "https://example.com/canvases");
  await expect.poll(async () => (await only(page))?.preview?.title).toBe(SITE.title);
  const link = await only(page);
  expect(link).toMatchObject({ width: 340, preview: { description: SITE.description } });
  expect(link.preview.icon).toMatch(/^data:image\/png/);
  expect(link.height).toBeGreaterThan(200);
  expect((await readStore(page, "assets")).map((a) => a.id)).toEqual([link.assetId]);

  // The picture only selects, the title opens.
  await page.context().route("https://example.com/**", (route) => route.fulfill({ body: "ok", contentType: "text/html" }));
  const box = await frame(page);
  const opened = page.context().waitForEvent("page");
  await page.mouse.click(box.x + 80, box.y + 40);
  await page.mouse.click(box.x + 60, box.y + link.height - 85);
  expect((await opened).url()).toBe("https://example.com/canvases");
  await page.bringToFront();

  await press(page, "Colour");
  await press(page, "Sage");
  expect(await only(page)).toMatchObject({ color: "sage" });
  await press(page, "Hide preview");
  expect(await only(page)).toMatchObject({ height: 76 });
  expect(await only(page)).not.toHaveProperty("assetId");
  await press(page, "Show preview");
  await expect.poll(async () => (await only(page)).assetId).toBeTruthy();

  // Stored here, so it survives without the website.
  await page.context().route("**/api/preview", (route) => route.abort());
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  expect((await readStore(page, "assets")).map((a) => a.id)).toContain((await only(page)).assetId);
});

test("a video link plays in its card, only after a click", async ({ page }) => {
  await answer(page, SITE);
  const requests: string[] = [];
  await page.context().route("https://www.youtube-nocookie.com/**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({ body: "<p>Player</p>", contentType: "text/html" });
  });
  await paste(page, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await expect.poll(async () => (await only(page))?.preview?.title).toBe(SITE.title);
  expect(requests).toEqual([]);
  const box = await frame(page);
  const link = await only(page);
  const picture = Math.round(link.width / Math.min(2.4, link.preview.ratio));
  await page.mouse.click(box.x + box.width / 2, box.y + picture / 2);
  await expect(page.frameLocator("iframe").getByText("Player")).toBeVisible();
  expect(requests[0]).toContain("/embed/dQw4w9WgXcQ");
  await page.getByRole("button", { name: "Stop video" }).click();
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("links stay plain when previews are off or not to be had", async ({ page }) => {
  await paste(page, "https://example.com/a", 400, 300);
  await press(page, "Show preview");
  await expect(page.getByText("doesn’t offer a preview")).toBeVisible();
  expect(await only(page)).not.toHaveProperty("preview");

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel("Load previews for new links").uncheck();
  await page.keyboard.press("Escape");
  let asked = 0;
  await page.context().route("**/api/preview", (route) => {
    asked++;
    return route.fulfill({ json: SITE });
  });
  await paste(page, "https://example.com/b", 800, 500);
  await expect.poll(async () => (await items(page)).length).toBe(2);
  await page.waitForTimeout(500);
  expect(asked).toBe(0);
});

test("deleted items wait in the trash", async ({ page }) => {
  await addNote(page, 400, 300, "First");
  await addNote(page, 800, 300, "Second");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await expect.poll(async () => (await readStore(page, "trash")).length).toBe(2);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await readStore(page, "trash")).length).toBe(0);
  await page.keyboard.press("Control+Shift+z");
  await saved(page);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();

  const trash = page.getByRole("dialog", { name: "Trash" });
  await page.getByRole("button", { name: "Trash" }).click();
  await trash.getByRole("listitem").filter({ hasText: "First" }).getByRole("button", { name: "Restore" }).click();
  await expect(trash).toHaveCount(0);
  await expect.poll(async () => (await items(page)).map((el) => el.text)).toEqual(["First"]);

  await page.getByRole("button", { name: "Trash" }).click();
  await expect(trash.getByRole("listitem")).toHaveCount(1);
  await trash.getByRole("button", { name: "Empty trash" }).click();
  await expect(trash.getByRole("alert")).toContainText("can’t be undone");
  await trash.getByRole("button", { name: "Delete for good" }).click();
  await expect(trash).toContainText("The trash is empty");
  expect(await readStore(page, "trash")).toEqual([]);
  expect(await items(page)).toHaveLength(1);
});

test("items of a deleted canvas come back on the open one", async ({ page }) => {
  await newCanvas(page);
  await expect(page.getByTestId("canvas-name")).not.toHaveText("My Canvas");
  await addNote(page, 500, 400, "Elsewhere");
  await saved(page);
  await openCanvas(page, "My Canvas");
  await page.getByRole("button", { name: "Workspace and canvases" }).click();
  await page.getByRole("button", { name: /^Delete / }).last().click();
  await page.getByRole("button", { name: /^Confirm deleting/ }).click();
  await expect.poll(async () => (await readStore(page, "trash")).length).toBe(1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Trash" }).click();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect.poll(async () => (await items(page)).length).toBe(1);
  const [canvas] = await readStore(page, "canvases");
  expect(await only(page)).toMatchObject({ text: "Elsewhere", canvasId: canvas.id });
});
