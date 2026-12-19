import type { Page } from "@playwright/test";
import { addNote, drop, expect, readStore, saved, test } from "./helpers";

// The folder dialog cannot be automated. The browser's private file system has the same
// interface as a folder on disk, so it takes the place of the folder the user would choose.
async function useFolder(page: Page, name: string) {
  await page.evaluate((folder) => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true });
  }, name);
}

const listFiles = (page: Page, name: string) =>
  page.evaluate(async (folder) => {
    const files: Record<string, string> = {};
    async function walk(dir: FileSystemDirectoryHandle, path: string) {
      for await (const entry of dir.values()) {
        if (entry.kind === "directory") await walk(entry as FileSystemDirectoryHandle, `${path}${entry.name}/`);
        else {
          const file = await (entry as FileSystemFileHandle).getFile();
          files[path + entry.name] = entry.name.endsWith(".json") ? await file.text() : String(file.size);
        }
      }
    }
    await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true }), "");
    return files;
  }, name);

const writeFile = (page: Page, path: string[], text: string) =>
  page.evaluate(
    async ({ path, text }) => {
      let dir = await navigator.storage.getDirectory();
      for (const part of path.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
      const out = await (await dir.getFileHandle(path.at(-1)!, { create: true })).createWritable();
      await out.write(text);
      await out.close();
    },
    { path, text },
  );

async function connect(page: Page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Folder & Workspace" }).click();
  await page.getByRole("button", { name: "Connect a folder" }).click();
}

const synced = (page: Page) => expect(page.getByRole("dialog")).toContainText("Up to date");
const close = (page: Page) => page.getByRole("button", { name: "Close" }).click();
const notesIn = (files: Record<string, string>, path = "") =>
  (JSON.parse(files[`${path}elements.json`]!) as { text?: string }[]).flatMap((e) => e.text ?? []).sort();

test("keeps a folder up to date with real files", async ({ page }) => {
  await useFolder(page, "docs");
  await addNote(page, 300, 250, "First");
  await drop(page, ["red.png"], 700, 450);
  await saved(page);
  await connect(page);
  await synced(page);
  await expect(page.getByTestId("folder-name")).toHaveText("docs");
  await close(page);
  let files = await listFiles(page, "docs");
  expect(notesIn(files)).toEqual(["First"]);
  const image = Object.keys(files).find((f) => /^assets\/images\/red-[0-9a-f]{8}\.png$/.test(f))!;
  expect(files[image]).toBe("3993");

  // Later changes arrive by themselves, and media that is gone here goes there too.
  await page.mouse.click(700, 450);
  await page.keyboard.press("Delete");
  await addNote(page, 900, 250, "Second");
  await expect.poll(async () => notesIn(await listFiles(page, "docs"))).toEqual(["First", "Second"]);
  await expect.poll(async () => Object.keys(await listFiles(page, "docs"))).not.toContain(image);

  // Still connected after a restart.
  await page.reload();
  await addNote(page, 900, 600, "Third");
  await expect.poll(async () => notesIn(await listFiles(page, "docs"))).toEqual(["First", "Second", "Third"]);
});

test("leaves other files alone by using a folder of its own", async ({ page }) => {
  await useFolder(page, "full");
  await writeFile(page, ["full", "taxes.txt"], "important");
  await connect(page);
  await synced(page);
  await expect(page.getByTestId("folder-name")).toHaveText("My Workspace");
  const files = Object.keys(await listFiles(page, "full"));
  expect(files).toContain("taxes.txt");
  expect(files).toContain("My Workspace/manifest.json");
  expect(files).not.toContain("manifest.json");
});

test("never overwrites changes made by someone else", async ({ page }) => {
  await useFolder(page, "shared");
  await addNote(page, 300, 250, "Mine");
  await saved(page);
  await connect(page);
  await synced(page);
  await close(page);

  // Another computer with the same folder adds a note.
  const files = await listFiles(page, "shared");
  const elements = JSON.parse(files["elements.json"]!);
  elements.push({ ...elements[0], id: "theirs", x: 800, text: "Theirs" });
  await writeFile(page, ["shared", "elements.json"], JSON.stringify(elements));
  await writeFile(page, ["shared", "manifest.json"], JSON.stringify({ ...JSON.parse(files["manifest.json"]!), revision: "other" }));

  await addNote(page, 300, 600, "Mine too");
  await expect(page.getByRole("status").first()).toContainText("no longer being updated");
  expect(notesIn(await listFiles(page, "shared"))).toEqual(["Mine", "Theirs"]);

  await page.getByRole("button", { name: "Details" }).click();
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Add to workspace" }).click();
  await expect.poll(async () => notesIn(await listFiles(page, "shared"))).toEqual(["Mine", "Mine too", "Theirs"]);
  expect((await readStore(page, "elements")).length).toBe(3);
});

test("opens a workspace from its folder, and stops when disconnected", async ({ page }) => {
  await useFolder(page, "move");
  await addNote(page, 300, 250, "Moving house");
  await drop(page, ["clip.webm"], 700, 450);
  await saved(page);
  await connect(page);
  await synced(page);
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect a folder" })).toBeVisible();
  await close(page);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await saved(page);
  await page.waitForTimeout(2000);
  expect(notesIn(await listFiles(page, "move"))).toEqual(["Moving house"]);

  await connect(page);
  await expect(page.getByRole("dialog", { name: "Import" })).toContainText("1 note, 1 video");
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.locator("video")).toHaveCount(1);
  expect(await readStore(page, "elements")).toHaveLength(2);
});

test("explains itself in browsers without folder access", async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker);
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Folder & Workspace" }).click();
  await expect(page.getByRole("dialog")).toContainText("works in Chrome and Edge");
  await context.close();
});
