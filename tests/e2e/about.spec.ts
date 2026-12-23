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
  await page.getByRole("button", { name: "Food" }).click();
  await expect(page.locator("#tags .off")).toHaveCount(3);
  await page.setViewportSize({ width: 1280, height: 800 });
  const card = page.locator(".f3");
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  // The cards land one after the other when they appear.
  await card.evaluate((el) => el.getAnimations().find((a) => (a as CSSAnimation).animationName === "land")?.finished.then(() => {}));
  const before = (await card.boundingBox())!;
  await page.mouse.move(before.x + 40, before.y + 40);
  await page.mouse.down();
  await page.mouse.move(before.x - 60, before.y + 140, { steps: 5 });
  await page.mouse.up();
  const after = (await card.boundingBox())!;
  // The card also floats a little by itself.
  expect(Math.abs(after.x - before.x + 100)).toBeLessThan(15);
  expect(Math.abs(after.y - before.y - 100)).toBeLessThan(15);
  await page.getByRole("link", { name: "Open Kept" }).first().click();
  await expect(page.getByTestId("canvas")).toBeVisible();
  expect((await readStore(page, "elements")).map((el) => el.text)).toEqual(["Still here"]);
});
