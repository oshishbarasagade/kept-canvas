import { addNote, expect, readStore, saved, test } from "./helpers";

test("the page about Kept opens next to the app and leads into it", async ({ page }) => {
  await addNote(page, 600, 400, "Still here");
  await saved(page);
  // The service worker answers for the app, but not for this page.
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("One canvas for everything you want to keep");
  for (const width of [1280, 700, 360]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const broken = await page.evaluate(async () => {
    const images = [...document.images];
    for (const image of images) image.loading = "eager";
    await Promise.allSettled(images.map((image) => image.decode()));
    return images.filter((image) => !image.naturalWidth).length;
  });
  expect(broken).toBe(0);
  const board = page.locator("#board");
  await board.scrollIntoViewIfNeeded();
  await expect(page.getByRole("button", { name: "Mix up" })).toBeVisible();
  await page.getByRole("button", { name: "Mix up" }).click();
  await expect(board).toHaveClass(/messy/);
  await page.getByRole("link", { name: "Open Kept" }).first().click();
  await expect(page.getByTestId("canvas")).toBeVisible();
  expect((await readStore(page, "elements")).map((el) => el.text)).toEqual(["Still here"]);
});
