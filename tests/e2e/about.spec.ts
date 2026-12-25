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
  await page.setViewportSize({ width: 1280, height: 800 });
  // The camera flies to a place on the canvas.
  const zoom = page.locator("#zoom");
  await expect(zoom).toHaveText("100%");
  await page.getByRole("button", { name: "Fly over it" }).click();
  await expect.poll(async () => parseInt((await zoom.textContent())!)).toBeLessThan(40);
  const board = page.locator("#board");
  await page.getByRole("button", { name: "Pictures", exact: true }).click();
  await expect(board).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByRole("button", { name: "Mix up" })).toBeVisible();
  await page.getByRole("button", { name: "Mix up" }).click();
  await expect(board).toHaveClass(/messy/);
  // Money counts once it is paid.
  await page.getByRole("button", { name: "Money", exact: true }).click();
  await expect(page.locator(".purse")).toBeInViewport({ ratio: 0.99 });
  for (let i = 3; i > 0; i--) await page.locator("#due li:not(.gone)").first().getByRole("button", { name: "Paid" }).click();
  await expect(page.locator("#earned")).toHaveText("₹61,000");
  await expect(page.locator("#owed")).toHaveText("Nothing left to be paid");
  await page.getByRole("button", { name: "Everyone paid. Start again" }).click();
  await expect(page.locator("#earned")).toHaveText("₹24,000");
  await page.getByRole("button", { name: "Food" }).click();
  await expect(page.locator("#tags .off")).toHaveCount(3);
  await page.setViewportSize({ width: 1280, height: 800 });
  // Kanban: a press moves a card on, dragging puts it anywhere.
  const done = page.locator("#cols .d");
  await page.getByRole("button", { name: "Find a good bakery" }).click();
  await expect(done.getByRole("button")).toHaveText(["Book flights", "Find a good bakery"]);
  await done.scrollIntoViewIfNeeded();
  const flat = page.getByRole("button", { name: "Rent a flat" });
  const start = (await flat.boundingBox())!;
  const goal = (await done.boundingBox())!;
  await page.mouse.move(start.x + 30, start.y + 20);
  await page.mouse.down();
  await page.mouse.move(goal.x + 60, goal.y + 40, { steps: 6 });
  await page.mouse.up();
  await expect(done.getByRole("button")).toHaveText(["Rent a flat", "Book flights", "Find a good bakery"]);
  // Stickers: pressed and dragged.
  const stickers = page.locator("#stick .sticker");
  const count = await stickers.count();
  const rocket = page.getByRole("button", { name: "Add rocket" });
  await rocket.click();
  await expect(stickers).toHaveCount(count + 1);
  const from = (await rocket.boundingBox())!;
  await page.mouse.move(from.x + 30, from.y + 30);
  await page.mouse.down();
  await page.mouse.move(from.x - 200, from.y - 60, { steps: 6 });
  await page.mouse.up();
  await expect(stickers).toHaveCount(count + 2);
  // The small tools.
  await page.getByLabel("Count down to").fill("2000-01-01");
  await expect(page.locator("#unit")).toHaveText("days ago");
  await page.getByRole("button", { name: "Noir" }).click();
  await expect(page.locator("#photo img")).toHaveCSS("filter", /noir/);
  await page.locator("#focus").click();
  await expect(page.locator("#time")).toHaveText("24:58");
  await page.locator("#focus").click();
  await expect(page.locator("#focus")).toHaveText("Go on");
  // The last canvas can be drawn on.
  const end = page.locator("#end");
  await end.scrollIntoViewIfNeeded();
  await end.evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
  await page.mouse.move(200, 300);
  await page.mouse.down();
  await page.mouse.move(420, 420, { steps: 4 });
  await page.mouse.up();
  await expect(end.locator("path")).toHaveCount(1);
  const card = page.locator(".f3");
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  // The camera flies back first.
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 0.99 });
  await expect(zoom).toHaveText("100%");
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
