import type { Page } from "@playwright/test";
import { drag, drop, expect, fixture, pixel, readStore, saved, test } from "./helpers";

test("drops several files at once and reports unsupported ones", async ({ page }) => {
  await drop(page, ["red.png", "green.jpg", "large.webp", "anim.gif", "clip.webm", "clip.mp4", "notes.txt"]);
  await expect(page.getByRole("status")).toContainText("“notes.txt” isn’t supported");
  await saved(page);
  const assets = await readStore(page, "assets");
  expect(assets.map((a) => a.mime).sort()).toEqual(["image/gif", "image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"]);
  expect(assets.every((a) => a.blob.isBlob && a.blob.size === a.size)).toBe(true);
  expect(await readStore(page, "elements")).toHaveLength(6);
});

test("adds files with the toolbar buttons", async ({ page }) => {
  for (const [name, file] of [["Add image", "red.png"], ["Add video", "clip.mp4"]] as const) {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name }).click();
    await expect(page.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await (await chooser).setFiles(fixture(file));
    await page.getByRole("button", { name: "Back to the tools" }).click();
    await expect(page.getByRole("button", { name: "Select" })).toHaveAttribute("aria-pressed", "true");
  }
  await expect.poll(() => readStore(page, "elements")).toHaveLength(2);
});

test("pastes images", async ({ page }) => {
  await page.mouse.move(500, 300);
  await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(50, 40);
    canvas.getContext("2d")!.fillRect(0, 0, 50, 40);
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([await canvas.convertToBlob()], "image.png", { type: "image/png" }));
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData, cancelable: true }));
  });
  await expect.poll(() => readStore(page, "elements")).toMatchObject([{ type: "image", x: 475, y: 280, width: 50 }]);
});

test("rejects a damaged image without leaving anything behind", async ({ page }) => {
  await page.evaluate(() => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])], "bad.png"));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer, cancelable: true }));
  });
  await expect(page.getByRole("status")).toContainText("damaged");
  expect(await readStore(page, "assets")).toEqual([]);
});

test("images are still there after a reload", async ({ page }) => {
  await drop(page, ["red.png"], 640, 400);
  await expect.poll(async () => (await pixel(page, 640, 400))[0]).toBeGreaterThan(150);
  await saved(page);
  await page.reload();
  await expect.poll(() => pixel(page, 640, 400)).toEqual([192, 32, 32]);
});

test("GIFs are animated", async ({ page }) => {
  await drop(page, ["anim.gif"], 640, 400);
  const colours = new Set<string>();
  await expect
    .poll(async () => {
      const [r, , b] = await pixel(page, 640, 400);
      if (r! > 200) colours.add("red");
      if (b! > 200) colours.add("blue");
      return colours.size;
    })
    .toBe(2);
});

for (const file of ["clip.webm", "clip.mp4"]) {
  test(`${file} plays muted, loops, and only makes sound on request`, async ({ page }) => {
    await drop(page, [file], 640, 400);
    const video = page.locator("video");
    const state = () => video.evaluate((v: HTMLVideoElement) => ({ paused: v.paused, muted: v.muted, loop: v.loop, inline: v.playsInline, autoplay: v.autoplay }));
    await expect.poll(state).toEqual({ paused: false, muted: true, loop: true, inline: true, autoplay: true });
    const times: number[] = [];
    for (let i = 0; i < 12; i++) {
      times.push(await video.evaluate((v: HTMLVideoElement) => v.currentTime));
      await page.waitForTimeout(200);
    }
    expect(times.some((t, i) => i > 0 && t < times[i - 1]!), `looped: ${times}`).toBe(true);

    await page.getByRole("button", { name: "Unmute video" }).click();
    await expect.poll(state).toMatchObject({ muted: false, paused: false });
    await page.getByRole("button", { name: "Mute video", exact: true }).click();
    await expect.poll(state).toMatchObject({ muted: true, paused: false });

    // Scrolled away: stops decoding. Back again: plays, but silently.
    await page.getByRole("button", { name: "Unmute video" }).click();
    await page.mouse.move(640, 600);
    await page.mouse.wheel(0, 800);
    await expect.poll(state).toMatchObject({ paused: true });
    await page.mouse.wheel(0, -800);
    await expect.poll(state).toMatchObject({ paused: false, muted: true });

    await page.reload();
    await expect.poll(state).toMatchObject({ paused: false, muted: true });
  });
}

test("a video keeps playing while it is moved, and only one has sound", async ({ page }) => {
  await drop(page, ["clip.webm", "clip.mp4"], 640, 400);
  await expect(page.locator("video")).toHaveCount(2);
  await page.mouse.click(200, 700);
  await page.evaluate(() => {
    const w = window as any;
    w.pauses = 0;
    for (const v of document.querySelectorAll("video")) v.addEventListener("pause", () => w.pauses++);
  });
  await drag(page, [400, 400], [450, 600]);
  expect(await page.evaluate(() => (window as any).pauses)).toBe(0);
  await page.mouse.click(200, 700);

  await page.getByRole("button", { name: "Unmute video" }).first().click();
  await page.getByRole("button", { name: "Unmute video" }).first().click();
  expect(await page.evaluate(() => [...document.querySelectorAll("video")].filter((v) => !v.muted).length)).toBe(1);
});

const playing = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("video")].filter((v) => !v.paused).length);

test("plays a few videos by itself and the others on request", async ({ page }) => {
  await drop(page, Array(12).fill("clip.webm"));
  await expect(page.locator("video")).toHaveCount(12);
  await page.keyboard.press("Shift+Digit1");
  // While the view is still moving, the choice of videos changes with it.
  await page.waitForTimeout(600);
  await expect.poll(() => playing(page)).toBe(8);

  // Starting another one lets a different one rest, so it never gets too much.
  const waiting = page.getByRole("button", { name: "Play video" });
  await expect(waiting).toHaveCount(4);
  const id = await page.evaluate(() => [...document.querySelectorAll("video")].find((v) => v.paused)!.dataset.id!);
  const isPlaying = () => page.evaluate((id) => !document.querySelector<HTMLVideoElement>(`video[data-id="${id}"]`)!.paused, id);
  const spot = await page.locator(`video[data-id="${id}"]`).boundingBox();
  const start = { x: spot!.x + spot!.width - 10 - 28 - 6 - 14, y: spot!.y + spot!.height - 24 };
  await page.mouse.click(start.x, start.y);
  await expect.poll(isPlaying).toBe(true);
  expect(await playing(page)).toBe(8);

  // A video the user paused stays paused, also after scrolling away and back.
  await page.mouse.click(start.x, start.y);
  await expect.poll(isPlaying).toBe(false);
  await page.mouse.move(640, 600);
  await page.mouse.wheel(0, 5000);
  await expect.poll(() => playing(page)).toBe(0);
  await page.mouse.wheel(0, -5000);
  await expect.poll(() => playing(page)).toBe(8);
  expect(await isPlaying()).toBe(false);
});

test("turning on the sound also starts a paused video, pausing turns it off", async ({ page }) => {
  await drop(page, ["clip.mp4"], 640, 400);
  const video = page.locator("video");
  const state = () => video.evaluate((v: HTMLVideoElement) => ({ paused: v.paused, muted: v.muted }));
  await expect.poll(state).toEqual({ paused: false, muted: true });
  await page.getByRole("button", { name: "Pause video" }).click();
  await expect.poll(state).toEqual({ paused: true, muted: true });
  await page.getByRole("button", { name: "Unmute video" }).click();
  await expect.poll(state).toEqual({ paused: false, muted: false });
  await page.getByRole("button", { name: "Pause video" }).click();
  await expect.poll(state).toEqual({ paused: true, muted: true });
  await page.getByRole("button", { name: "Play video" }).click();
  await expect.poll(state).toEqual({ paused: false, muted: true });
});
