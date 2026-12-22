import type { Page } from "@playwright/test";
import { addNote, expect, frame, pixel, readStore, saved, test, showTools } from "./helpers";

async function openPanel(page: Page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Font & Appearance" }).click();
}
const close = (page: Page) => page.getByRole("button", { name: "Close" }).click();
const choose = (page: Page, group: string, name: string) =>
  page.getByRole("radiogroup", { name: group, exact: true }).getByRole("radio", { name }).click();
const css = (page: Page, selector: string, property: string) =>
  page.locator(selector).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);
const settings = async (page: Page) =>
  Object.fromEntries((await readStore(page, "settings")).map((r) => [r.key, r.value]));

test("every setting works at once and is restored", async ({ page }) => {
  await addNote(page, 400, 300, "Some words to measure with every font");
  await showTools(page);
  const toolBefore = (await page.getByRole("button", { name: "Add note" }).boundingBox())!.width;
  await openPanel(page);

  await choose(page, "Font", "Geist");
  await expect.poll(() => css(page, "body", "font-family")).toContain("Geist");
  await choose(page, "Font size", "Large");
  expect(await css(page, "body", "font-size")).toBe("14.56px");
  await choose(page, "Density", "Compact");
  await page.getByRole("switch", { name: "Grid" }).click();
  await choose(page, "Theme", "Light");
  expect(await css(page, "header", "background-color")).toBe("rgb(248, 247, 244)");
  // The canvas goes along with the theme, and can then be set on its own.
  expect(await css(page, '[data-testid="canvas"]', "background-color")).toBe("rgb(242, 241, 237)");
  await choose(page, "Canvas background", "Custom");
  await page.getByLabel("Background colour").fill("#345678");
  expect(await css(page, '[data-testid="canvas"]', "background-color")).toBe("rgb(52, 86, 120)");
  await close(page);
  expect(await css(page, '[data-testid="canvas"]', "background-image")).toContain("radial-gradient");
  expect((await page.getByRole("button", { name: "Add note" }).boundingBox())!.width).toBeLessThan(toolBefore);

  await saved(page);
  expect(await settings(page)).toMatchObject({
    font: "geist", fontSize: "large", theme: "light", background: "#345678", grid: true, density: "compact",
  });
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  expect(await css(page, "body", "font-family")).toContain("Geist");
  expect(await css(page, "body", "font-size")).toBe("14.56px");
  expect(await css(page, '[data-testid="canvas"]', "background-color")).toBe("rgb(52, 86, 120)");
  expect(await page.evaluate(() => ({ ...document.documentElement.dataset }))).toMatchObject({
    theme: "light", density: "compact", size: "large", canvas: "dark",
  });
});

test("every font is there, also offline", async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await openPanel(page);
  for (const name of ["Geist", "DM Sans", "Roboto", "Plus Jakarta Sans", "Inter"]) {
    await choose(page, "Font", name);
    await expect.poll(() => css(page, "body", "font-family")).toContain(name);
    const loaded = await page.evaluate(
      (family) => [...document.fonts].some((f) => f.family.replace(/"/g, "") === family && f.status === "loaded"),
      name,
    );
    expect(loaded, name).toBe(true);
  }
  await choose(page, "Font", "System Default");
  await expect.poll(() => css(page, "body", "font-family")).toMatch(/^ui-sans-serif/);
});

test("notes fit their text in every size, and get their size back", async ({ page }) => {
  await addNote(page, 500, 350, "A long thought that keeps going on and on. ".repeat(7));
  const before = await frame(page);
  await openPanel(page);
  await choose(page, "Font size", "Large");
  await close(page);
  const large = await frame(page);
  expect(large.height).toBeGreaterThan(before.height + 20);
  await saved(page);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await page.mouse.click(500, 350);
  expect((await frame(page)).height).toBe(large.height);
  await openPanel(page);
  await choose(page, "Font size", "Medium");
  await close(page);
  await page.reload();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await page.mouse.click(500, 350);
  expect((await frame(page)).height).toBe(before.height);
});

test("text and lines stay readable on any background", async ({ page }) => {
  await page.keyboard.press("a");
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(600, 300, { steps: 3 });
  await page.mouse.up();
  await page.mouse.click(900, 600);
  await expect.poll(async () => (await pixel(page, 480, 300))[0]).toBeGreaterThan(200);
  await openPanel(page);
  await choose(page, "Canvas background", "Light");
  await close(page);
  await expect.poll(async () => (await pixel(page, 480, 300))[0]).toBeLessThan(80);
  // Only the canvas changed, the interface is still dark.
  expect(await css(page, "header", "background-color")).toBe("rgb(35, 36, 41)");
});

test("plain notes stand out from a light canvas", async ({ page }) => {
  await addNote(page, 500, 350, "Visible");
  await openPanel(page);
  await choose(page, "Theme", "Light");
  await close(page);
  await page.mouse.click(1000, 650);
  await expect.poll(() => pixel(page, 600, 400)).toEqual([255, 255, 255]);
  expect(await pixel(page, 370, 350)).toEqual([242, 241, 237]);
});

test("the system theme follows the device", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openPanel(page);
  await choose(page, "Theme", "System");
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  expect(await theme()).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(theme).toBe("dark");
  expect(await css(page, '[data-testid="canvas"]', "background-color")).toBe("rgb(32, 33, 39)");
});
