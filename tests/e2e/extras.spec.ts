import type { Page } from "@playwright/test";
import { drop, expect, fixture, pixel, readStore, saved, showTools, test, tool } from "./helpers";

// A microphone that beeps, for the voice notes.
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

const items = async (page: Page) => {
  await saved(page);
  return readStore(page, "elements");
};
const more = async (page: Page, name: string) => {
  await showTools(page);
  await page.getByRole("button", { name: "More tools" }).click();
  await page.getByRole("button", { name, exact: true }).click();
};
const panel = (page: Page) => page.getByRole("dialog", { name: "Emojis" });

test.describe("emojis", () => {
  test("search, click, drag and undo", async ({ page }) => {
    await tool(page, "Emojis");
    await panel(page).getByLabel("Search emojis").fill("fire");
    await panel(page).getByRole("button", { name: "fire", exact: true }).click();
    await panel(page).getByLabel("Search emojis").fill("heart");
    const heart = (await panel(page).getByRole("button", { name: "red heart", exact: true }).boundingBox())!;
    await page.mouse.move(heart.x + 10, heart.y + 10);
    await page.mouse.down();
    await page.mouse.move(900, 300, { steps: 5 });
    await page.mouse.up();
    // Both are there, and the panel stays open for more.
    await expect(panel(page)).toBeVisible();
    await expect.poll(async () => (await items(page)).length).toBe(2);
    const [a, b] = (await items(page)).sort((x, y) => x.z - y.z);
    expect(a).toMatchObject({ type: "emoji", emoji: "🔥" });
    expect(b).toMatchObject({ emoji: "❤️", x: 852, y: 252, width: 96, height: 96 });
    // A real picture is drawn.
    await expect.poll(async () => { const [r, g] = await pixel(page, 900, 300); return r! - g!; }).toBeGreaterThan(100);
    await page.mouse.click(1000, 700);
    await expect(panel(page)).toBeHidden();
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(1);
  });

  test("a long press opens the skin tones, and the choice is remembered", async ({ page }) => {
    await tool(page, "Emojis");
    await panel(page).getByLabel("Search emojis").fill("waving hand");
    const hand = (await panel(page).getByRole("button", { name: "waving hand", exact: true }).boundingBox())!;
    await page.mouse.move(hand.x + 10, hand.y + 10);
    await page.mouse.down();
    await expect(page.getByRole("group", { name: "Skin tones for waving hand" })).toBeVisible();
    await page.mouse.up();
    expect(await items(page)).toHaveLength(0);
    await page.getByRole("button", { name: "Medium dark", exact: true }).click();
    expect(await items(page)).toMatchObject([{ emoji: "👋🏾" }]);
    await page.reload();
    await tool(page, "Emojis");
    await expect(panel(page).getByRole("region", { name: "Recently used" }).getByRole("button")).toHaveAttribute("data-emoji", "👋🏾");
  });

  test("a whole pack is one group and one undo step", async ({ page }) => {
    await tool(page, "Emojis");
    await panel(page).getByRole("button", { name: "Add all Travel stickers" }).click();
    const all = await items(page);
    expect(all).toHaveLength(16);
    expect(new Set(all.map((el) => el.group)).size).toBe(1);
    await panel(page).getByRole("button", { name: "Close emojis" }).click();
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(0);
  });
});

test("Kanban: add cards, move one to the next column", async ({ page }) => {
  await more(page, "Kanban board");
  await page.mouse.click(640, 350);
  const titles = (await items(page)).sort((a, b) => a.x - b.x).map((el) => el.title);
  expect(titles).toEqual(["To do", "Doing", "Done"]);
  const columns = (await items(page)).sort((a, b) => a.x - b.x);
  // The canvas starts at the top left of the window.
  const foot = { x: columns[0].x + 140, y: columns[0].y + columns[0].height - 22 };
  await page.mouse.click(640, 740);
  const add = async (text: string) => {
    const column = (await items(page)).find((el) => el.title === "To do")!;
    await page.mouse.click(foot.x, column.y + column.height - 22);
    await page.keyboard.type(text);
    await page.keyboard.press("Escape");
    await page.mouse.click(640, 760);
  };
  await add("First");
  await add("Second");
  const find = async (text: string) => (await items(page)).find((el) => el.text === text)!;
  const first = await find("First");
  expect((await find("Second")).y).toBe(first.y + first.height + 10);
  await page.mouse.move(first.x + 100, first.y + 20);
  await page.mouse.down();
  await page.mouse.move(columns[1].x + 150, columns[1].y + 90, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await find("First")).x).toBe(columns[1].x + 12);
  // The other one moves up.
  expect((await find("Second")).y).toBe(first.y);
  await page.keyboard.press("Control+z");
  expect((await find("First")).x).toBe(first.x);
  expect((await find("Second")).y).toBeGreaterThan(first.y);
});

test("a countdown is added and changed", async ({ page }) => {
  await more(page, "Countdown");
  await page.mouse.click(640, 400);
  await page.keyboard.type("Germany trip");
  const dialog = page.getByRole("dialog", { name: "Add countdown" });
  await dialog.getByRole("button", { name: "Next month" }).click();
  await dialog.locator('[data-day$="-15"]').click();
  await expect(dialog).toContainText(/\d+ days left/);
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  expect(await items(page)).toMatchObject([{ type: "countdown", title: "Germany trip" }]);
  await page.getByRole("button", { name: "Edit countdown" }).click();
  await page.getByLabel("What are you counting down to?").fill("Berlin");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  expect(await items(page)).toMatchObject([{ title: "Berlin" }]);
});

test("the focus timer goes on to the break", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: "Focus timer" }).click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.clock.runFor(61_000);
  await expect(page.getByRole("timer")).toHaveText("23:59");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.clock.runFor(60_000);
  await expect(page.getByRole("timer")).toHaveText("23:59");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.clock.fastForward(24 * 60_000);
  await expect(page.getByText("Time for a break of 5 minutes.")).toBeVisible();
  await expect(page.getByText("1 round done today")).toBeVisible();
  await page.clock.fastForward(5 * 60_000 + 2000);
  await expect(page.getByRole("timer")).toHaveText("25:00");
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
});

test("crop and filter an image, save it as it looks, undo", async ({ page }) => {
  await drop(page, ["green.jpg"], 640, 400);
  await saved(page);
  const [before] = await items(page);
  await page.getByRole("button", { name: "Crop and filters" }).click();
  const dialog = page.getByRole("dialog", { name: "Crop and filters" });
  const corner = (await dialog.getByTestId("crop-nw").boundingBox())!;
  const area = (await dialog.getByTestId("crop").boundingBox())!;
  await page.mouse.move(corner.x + 4, corner.y + 4);
  await page.mouse.down();
  await page.mouse.move(corner.x + 4 + area.width / 2, corner.y + 4 + area.height / 2, { steps: 6 });
  await page.mouse.up();
  await dialog.getByRole("button", { name: "Mono" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  const [after] = await items(page);
  expect(after.filter).toBe("mono");
  expect(after.width / before.width).toBeCloseTo(0.5, 1);
  // What still shows stays where it was.
  expect(after.x + after.width).toBeCloseTo(before.x + before.width, 0);
  expect(after.y + after.height).toBeCloseTo(before.y + before.height, 0);
  const at = { x: after.x + after.width / 2, y: after.y + after.height / 2 };
  await expect.poll(async () => { const [r, g] = await pixel(page, at.x, at.y); return Math.abs(r! - g!); }).toBeLessThan(4);

  const download = page.waitForEvent("download");
  await page.keyboard.press("Control+s");
  const path = await (await download).path();
  const size = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
    return bitmap.width;
  }, (await import("node:fs")).readFileSync(path).toString("base64"));
  const [asset] = await readStore(page, "assets");
  expect(size / asset.width).toBeCloseTo(0.5, 1);

  await page.keyboard.press("Control+z");
  expect(await items(page)).toMatchObject([{ width: before.width, x: before.x }]);
});

test("a PDF becomes a frame with its pages", async ({ page }) => {
  const chooser = page.waitForEvent("filechooser");
  await more(page, "Open a PDF");
  await (await chooser).setFiles(fixture("pages.pdf"));
  await expect(page.getByTestId("selection")).toBeVisible({ timeout: 20_000 });
  const all = await items(page);
  expect(all.filter((el) => el.type === "frame")).toMatchObject([{ title: "pages" }]);
  expect(all.filter((el) => el.type === "image")).toHaveLength(3);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(0);
});

test("a damaged PDF is explained", async ({ page }) => {
  const chooser = page.waitForEvent("filechooser");
  await more(page, "Open a PDF");
  await (await chooser).setFiles({ name: "bad.pdf", mimeType: "application/pdf", buffer: Buffer.from("nothing") });
  await expect(page.getByText("“bad.pdf” is damaged and can’t be opened.")).toBeVisible();
  expect(await readStore(page, "elements")).toHaveLength(0);
});

test.describe("voice notes", () => {
  test("are recorded onto the canvas, or discarded", async ({ page }) => {
    const bar = page.getByRole("group", { name: "Voice note" });
    await more(page, "Voice note");
    await expect(bar.getByRole("timer")).toHaveText("0:02");
    await bar.getByRole("button", { name: "Discard recording" }).click();
    await expect(bar).toBeHidden();
    expect(await readStore(page, "elements")).toHaveLength(0);

    await more(page, "Voice note");
    await expect(bar.getByRole("timer")).toHaveText("0:02");
    await bar.getByRole("button", { name: "Done" }).click();
    await expect(bar).toBeHidden();
    const [note] = await items(page);
    expect(note).toMatchObject({ type: "audio" });
    expect(note.name).toMatch(/^Voice note/);
    expect(note.duration).toBeGreaterThan(1);
  });
});
