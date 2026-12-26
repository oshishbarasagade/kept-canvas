import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { addNote, drag, expect, fixture, frame, newCanvas, openCanvas, pixel, readStore, saved, test, tool } from "./helpers";

const items = async (page: Page) => {
  await saved(page);
  return readStore(page, "elements");
};
const only = async (page: Page) => (await items(page))[0];
const bar = (page: Page) => page.getByRole("toolbar", { name: "Selected items" });
const press = (page: Page, name: string) => bar(page).getByRole("button", { name }).click();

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
  await press(page, "Custom colour");
  await page.getByLabel("Colour code").fill("#ff0000");
  await page.keyboard.press("Enter");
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

  // Picture and text can be turned off, but never both.
  await press(page, "Preview");
  expect((await only(page)).height).toBeLessThan(170);
  await press(page, "Link info");
  const bare = await only(page);
  expect(bare).toMatchObject({ hideInfo: true });
  expect(bare).not.toHaveProperty("hidePicture");
  await press(page, "Caption");
  await page.keyboard.type("Read this first");
  await page.keyboard.press("Enter");
  expect(await only(page)).toMatchObject({ caption: "Read this first" });
  expect((await only(page)).height).toBeGreaterThan(bare.height);
  await press(page, "Link info");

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
  await press(page, "Stop video");
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("links stay plain when previews are off or not to be had", async ({ page }) => {
  await paste(page, "https://example.com/a", 400, 300);
  await press(page, "Preview");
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

test("links without a preview get one when the canvas is opened, and undo leaves it alone", async ({ page }) => {
  await paste(page, "https://example.com/old");
  expect(await only(page)).not.toHaveProperty("preview");
  await answer(page, SITE);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect.poll(async () => (await only(page)).preview?.title).toBe(SITE.title);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("the colour picker works with pointer and keys", async ({ page }) => {
  await addNote(page, 700, 400, "Paint me");
  const before = await only(page);
  await press(page, "Colour");
  await press(page, "Custom colour");
  const shade = (await page.getByRole("slider", { name: "Shade" }).boundingBox())!;
  await drag(page, [shade.x + 20, shade.y + 20], [shade.x + shade.width + 30, shade.y - 20]);
  await page.getByRole("slider", { name: "Hue" }).fill("240");
  expect(await only(page)).toMatchObject({ color: "#0000ff" });
  await page.keyboard.press("ArrowLeft");
  const after = await only(page);
  expect(after).toMatchObject({ x: before.x, y: before.y, color: "#0004ff" });
  await page.getByLabel("Colour code").fill("nope");
  await page.getByLabel("Colour code").press("Enter");
  await expect(page.getByLabel("Colour code")).toHaveValue(after.color);
});

test("colour panels stay inside a low window", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 460 });
  const inside = () => expect(page.getByLabel("Colour code")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("f");
  await page.getByRole("radio", { name: "Custom colour" }).click();
  await inside();
  await page.keyboard.press("r");
  await page.mouse.click(600, 250);
  await press(page, "Colour");
  await press(page, "Custom colour");
  await inside();
  // Below the colours, a shape has three sliders. The last one must be reachable too.
  await expect(page.getByRole("slider", { name: "Opacity" })).toBeInViewport({ ratio: 1 });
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

test("the text of a note grows when it is stretched from a corner", async ({ page }) => {
  await addNote(page, 400, 250, "# Goals\n- 50K followers\n- 13 apps");
  const size = async () => (await readStore(page, "elements"))[0].size;
  const box = await frame(page);
  await drag(page, [box.x + box.width, box.y + box.height], [box.x + box.width * 2, box.y + box.height * 2]);
  await saved(page);
  expect(await size()).toBeCloseTo(2, 1);

  // While writing, the text has the same size.
  await page.keyboard.press("Enter");
  const usual = await page.getByLabel("Note", { exact: true }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(usual).toBeGreaterThan(24);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Colour" }).click();
  await page.getByLabel("Text", { exact: false }).last().fill("150");
  await saved(page);
  await expect.poll(size).toBe(1.5);
});
