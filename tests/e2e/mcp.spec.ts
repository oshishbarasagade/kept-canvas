import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { Page } from "@playwright/test";
import { addNote, drop, expect, saved, test } from "./helpers";

/** Lets the real app fill a folder in the browser, then copies it to the disk. */
async function connectFolder(page: Page) {
  await page.evaluate(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("kept", { create: true });
  });
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Folder & Workspace" }).click();
  await page.getByRole("button", { name: "Connect a folder" }).click();
  await expect(page.getByRole("dialog")).toContainText("Up to date");
  await page.getByRole("button", { name: "Close" }).click();
}

async function copyToDisk(page: Page, target: string) {
  const files = await page.evaluate(async () => {
    const result: Record<string, string> = {};
    async function walk(dir: FileSystemDirectoryHandle, path: string) {
      for await (const entry of dir.values()) {
        if (entry.kind === "directory") await walk(entry as FileSystemDirectoryHandle, `${path}${entry.name}/`);
        else {
          const bytes = new Uint8Array(await (await (entry as FileSystemFileHandle).getFile()).arrayBuffer());
          result[path + entry.name] = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
        }
      }
    }
    await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle("kept"), "");
    return result;
  });
  for (const [path, data] of Object.entries(files)) {
    await mkdir(dirname(join(target, path)), { recursive: true });
    await writeFile(join(target, path), Buffer.from(data, "base64"));
  }
}

async function fingerprint(folder: string) {
  const hash = createHash("sha256");
  for (const entry of (await readdir(folder, { recursive: true, withFileTypes: true })).filter((e) => e.isFile())) {
    hash.update(entry.name).update(await readFile(join(entry.parentPath, entry.name)));
  }
  return hash.digest("hex");
}

type Content = { type: string; text?: string; data?: string; mimeType?: string };

async function startServer(folder: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: ["mcp/dist/server/index.mjs", folder] }),
  );
  return {
    client,
    async call(name: string, args: Record<string, unknown> = {}) {
      const result = await client.callTool({ name, arguments: args });
      const content = result.content as Content[];
      return {
        isError: result.isError === true,
        text: content.flatMap((c) => c.text ?? []).join("\n"),
        images: content.filter((c) => c.type === "image"),
      };
    },
  };
}

/** Size of a picture, and its colour at a place given as fractions. */
const look = (page: Page, picture: Content, x = 0.5, y = 0.5) =>
  page.evaluate(
    async ({ data, type, x, y }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!;
      g.drawImage(bitmap, 0, 0);
      const color = [...g.getImageData(x * bitmap.width, y * bitmap.height, 1, 1).data.slice(0, 3)];
      return { width: bitmap.width, height: bitmap.height, color };
    },
    { data: picture.data!, type: picture.mimeType!, x, y },
  );

test("Claude can read what the app wrote", async ({ page }) => {
  test.setTimeout(90_000);
  await addNote(page, 250, 200, "Buy a tent");
  await page.keyboard.press("Escape");
  await page.keyboard.press("k");
  await page.mouse.click(250, 500);
  await page.keyboard.type("Book train");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Pack");
  await page.keyboard.press("Escape");
  await drop(page, ["red.png"], 640, 300);
  await drop(page, ["clip.mp4"], 1000, 550);
  await saved(page);
  await connectFolder(page);
  const folder = await mkdtemp(join(tmpdir(), "kept-e2e-"));
  await copyToDisk(page, folder);
  const before = await fingerprint(folder);

  const { client, call } = await startServer(folder);
  try {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "find_items", "list_canvases", "list_todos", "read_canvas", "view_canvas", "view_image", "view_video",
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);

    expect((await call("list_canvases")).text).toContain("(open in Kept): 1 note, 1 to-do list, 1 image, 1 video");
    const all = (await call("read_canvas")).text;
    for (const part of ["Buy a tent", "[ ] Book train", "[ ] Pack", "red.png", "clip.mp4"]) expect(all).toContain(part);
    // The path works, so Claude can open the original.
    const path = /file: (.*red-.*\.png)/.exec(all)![1]!;
    expect((await readFile(path)).equals(await readFile("tests/e2e/fixtures/red.png"))).toBe(true);

    expect((await call("list_todos")).text).toContain("2 open tasks");
    expect((await call("find_items", { query: "TENT buy" })).text).toContain("1 found");
    expect((await call("find_items", { types: ["video"] })).text).toContain("clip.mp4");
    expect((await call("find_items", { query: "boat" })).text).toBe("Nothing found.");

    const image = await call("view_image", { item: "red.png" });
    expect(image.images).toHaveLength(1);
    const { color } = await look(page, image.images[0]!);
    expect(color[0]).toBeGreaterThan(180);
    expect(color[1]).toBeLessThan(90);

    const video = await call("view_video", { item: "clip", frames: 3 });
    expect(video.images).toHaveLength(3);
    expect(video.text).toMatch(/length: 0:\d/);
    expect(new Set(video.images.map((i) => i.data)).size).toBe(3);
    expect((await call("view_video", { item: "clip", frames: 1, from: 999 })).images).toHaveLength(1);

    const canvas = await call("view_canvas");
    const whole = await look(page, canvas.images[0]!, 0.002, 0.002);
    expect(whole.width).toBeGreaterThan(900);
    expect(whole.color.every((c, i) => Math.abs(c - [32, 33, 39][i]!) < 6)).toBe(true);
    await test.info().attach("canvas.jpg", { body: Buffer.from(canvas.images[0]!.data!, "base64"), contentType: "image/jpeg" });

    const wrong = await call("view_image", { item: "nothing" });
    expect(wrong).toMatchObject({ isError: true, text: expect.stringContaining("There is no image “nothing”") });
    expect(await fingerprint(folder)).toBe(before);

    // Later changes are seen without a restart.
    await addNote(page, 250, 380, "Sleeping bag");
    await expect(async () => {
      await copyToDisk(page, folder);
      expect((await call("find_items", { query: "sleeping" })).text).toContain("1 found");
    }).toPass({ timeout: 15_000 });
  } finally {
    await client.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test("Claude gets told how to connect a folder", async () => {
  const { client, call } = await startServer(join(tmpdir(), "kept-does-not-exist"));
  try {
    const result = await call("list_canvases");
    expect(result.isError).toBe(true);
    expect(result.text).toContain("Connect a folder");
  } finally {
    await client.close();
  }
});
