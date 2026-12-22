import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { Page } from "@playwright/test";
import { addNote, drop, expect, newCanvas, openCanvas, readStore, saved, test } from "./helpers";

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

async function startServer(folder: string, wait = 15_000) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: ["mcp/dist/server/index.mjs", folder], env: { ...getDefaultEnvironment(), KEPT_WAIT: String(wait) } }),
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
      "add_items", "edit_note", "edit_todo",
      "find_items", "list_canvases", "list_todos", "read_canvas", "view_canvas", "view_image", "view_video",
    ]);
    expect(tools.filter((t) => t.annotations?.readOnlyHint)).toHaveLength(7);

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

/** Stands in for a folder on the disk: requests go to the browser, and results come back. */
async function exchange(page: Page, folder: string) {
  const inbox = join(folder, "inbox");
  const names = (await readdir(inbox).catch(() => [])).filter((n) => !n.endsWith(".tmp") && !n.endsWith(".txt"));
  // The request goes last, like on a disk, where its files are there before it.
  names.sort((a, b) => Number(a.endsWith(".json")) - Number(b.endsWith(".json")));
  for (const name of names) {
    const data = (await readFile(join(inbox, name))).toString("base64");
    await page.evaluate(
      async ({ name, data }) => {
        const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("kept");
        const dir = await root.getDirectoryHandle("inbox", { create: true });
        const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
        await out.write(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
        await out.close();
      },
      { name, data },
    );
  }
  const left = () =>
    page.evaluate(async () => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("kept");
      const found: string[] = [];
      for await (const entry of (await root.getDirectoryHandle("inbox", { create: true })).values()) found.push(entry.name);
      return found;
    });
  await expect.poll(async () => (await left()).filter((n) => !n.endsWith(".txt"))).toEqual([]);
  await copyToDisk(page, folder);
  for (const name of names) await rm(join(inbox, name), { force: true });
}

const items = async (page: Page, type: string) => (await readStore(page, "elements")).filter((e) => e.type === type);

test("Claude can add to a canvas and change it, and the user can undo that", async ({ page }) => {
  test.setTimeout(90_000);
  await addNote(page, 300, 300, "Mine");
  await saved(page);
  await connectFolder(page);
  const folder = await mkdtemp(join(tmpdir(), "kept-e2e-"));
  await copyToDisk(page, folder);
  const { client, call } = await startServer(folder);
  /** Calls a tool and plays the disk until it answers. */
  const change = async (name: string, args: Record<string, unknown>) => {
    const answer = call(name, args);
    await expect.poll(async () => (await readdir(join(folder, "inbox")).catch(() => [])).some((n) => n.endsWith(".json"))).toBe(true);
    await exchange(page, folder);
    return answer;
  };
  try {
    const added = await change("add_items", {
      frame: "Trip",
      items: [
        { type: "note", text: "From Claude", color: "sky" },
        { type: "todo", tasks: [{ text: "Tent" }, { text: "Map", done: true }] },
        { type: "link", url: "example.com", title: "Example" },
        { type: "heading", text: "Plan" },
        { type: "file", path: join(process.cwd(), "tests/e2e/fixtures/red.png") },
        { type: "file", path: join(process.cwd(), "tests/e2e/fixtures/clip.mp4") },
      ],
    });
    expect(added.text).toMatch(/^Done\./);
    await expect(page.getByText("Claude added 6 items")).toBeVisible();
    const all = await readStore(page, "elements");
    expect(all).toHaveLength(8);
    const [frame] = all.filter((e) => e.type === "frame");
    const mine = all.find((e) => e.text === "Mine")!;
    const fresh = all.filter((e) => e !== frame && e !== mine);
    // Everything is inside the frame, and nothing overlaps.
    for (const [i, a] of fresh.entries()) {
      expect(a.x >= frame.x && a.y >= frame.y && a.x + a.width <= frame.x + frame.width && a.y + a.height <= frame.y + frame.height).toBe(true);
      for (const b of fresh.slice(i + 1)) {
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
    }
    expect(frame.x).toBeGreaterThan(mine.x + mine.width);
    expect((await call("read_canvas")).text).toContain("    - note");
    expect((await call("list_todos")).text).toContain("[ ] Tent");
    await page.getByRole("button", { name: "Show" }).click();
    await expect(page.locator("video")).toHaveCount(1);

    const todo = (await items(page, "todo"))[0]!;
    const ticked = await change("edit_todo", { item: todo.id.slice(0, 8), done: ["tent"], add: ["Water"] });
    expect(ticked.text).toMatch(/^Done\./);
    expect((await items(page, "todo"))[0].items).toEqual([
      { text: "Tent", done: true }, { text: "Map", done: true }, { text: "Water", done: false },
    ]);

    // One step back undoes one request.
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await items(page, "todo"))[0].items).toHaveLength(2);
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await readStore(page, "elements")).map((e) => e.text)).toEqual(["Mine"]);

    // The folder on the disk is behind now, so this builds on what the user no longer has.
    const late = await change("edit_todo", { item: todo.id, done: ["Water"] });
    expect(late).toMatchObject({ isError: true, text: "The item is no longer on the canvas." });
    expect(await readStore(page, "elements")).toHaveLength(1);

    // What Claude did not see is not overwritten.
    await copyToDisk(page, folder);
    await page.getByTestId("canvas").click({ position: { x: 900, y: 700 } });
    await page.keyboard.press("Shift+Digit1");
    const stale = call("edit_note", { item: mine.id, text: "Claude’s", mode: "replace" });
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Control+End");
    await page.keyboard.type(" and new");
    await page.keyboard.press("Escape");
    await saved(page);
    await exchange(page, folder);
    expect(await stale).toMatchObject({ isError: true, text: expect.stringContaining("changed in the meantime") });
    expect((await readStore(page, "elements"))[0].text).toBe("Mine and new");

    const bad = await call("add_items", { items: [{ type: "file", path: join(process.cwd(), "package.json") }] });
    expect(bad).toMatchObject({ isError: true, text: expect.stringContaining("isn’t an image") });
  } finally {
    await client.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test("Claude's changes wait for the app, and reach canvases that are not open", async ({ page }) => {
  await addNote(page, 300, 300, "First canvas");
  await newCanvas(page);
  await addNote(page, 300, 300, "Second canvas");
  await saved(page);
  await connectFolder(page);
  const folder = await mkdtemp(join(tmpdir(), "kept-e2e-"));
  await copyToDisk(page, folder);
  const { client, call } = await startServer(folder, 500);
  try {
    const waiting = await call("add_items", { canvas: "My Canvas", items: [{ type: "note", text: "Later" }] });
    expect(waiting.text).toBeTruthy();
    const queued = await call("add_items", {
      canvas: (await readStore(page, "canvases")).sort((a, b) => a.createdAt - b.createdAt)[0].id,
      items: [{ type: "note", text: "Queued" }],
    });
    expect(queued.text).toContain("Not done yet");
    await exchange(page, folder);
    await expect(page.getByText("on “My Canvas”")).toBeVisible();
    await openCanvas(page, "My Canvas");
    await expect.poll(async () => (await items(page, "note")).length).toBe(4);
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await items(page, "note")).map((e) => e.text).sort()).toEqual(["First canvas", "Second canvas"]);
  } finally {
    await client.close();
    await rm(folder, { recursive: true, force: true });
  }
});
