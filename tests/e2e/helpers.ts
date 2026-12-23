import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { expect, type Page, test as base } from "@playwright/test";

const TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  webm: "video/webm", mp4: "video/mp4", wav: "audio/wav", txt: "text/plain",
};

export const fixture = (name: string) => `tests/e2e/fixtures/${name}`;

/** Fails a test when the page logs an error or throws. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    // No test may depend on other websites. The ones about previews answer this themselves.
    await page.context().route("**/api/preview", (route) => route.fulfill({ json: {} }));
    await page.goto("/");
    await expect(page.getByTestId("canvas")).toBeVisible();
    await use(page);
    expect(errors).toEqual([]);
  },
});
export { expect };

export async function drop(page: Page, names: string[], x = 640, y = 400) {
  const files = names.map((name) => ({
    name: basename(name),
    type: TYPES[name.split(".").pop()!] ?? "",
    data: name.endsWith(".txt") ? Buffer.from("text").toString("base64") : readFileSync(fixture(name)).toString("base64"),
  }));
  await page.evaluate(async ({ files, x, y }) => {
    const dataTransfer = new DataTransfer();
    for (const f of files) {
      const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
      dataTransfer.items.add(new File([bytes], f.name, { type: f.type }));
    }
    const init = { bubbles: true, cancelable: true, dataTransfer, clientX: x, clientY: y };
    const target = document.elementFromPoint(x, y)!;
    target.dispatchEvent(new DragEvent("dragover", init));
    const event = new DragEvent("drop", init);
    target.dispatchEvent(event);
    if (!event.defaultPrevented) throw new Error("The browser would have opened the file");
  }, { files, x, y });
}

/** Reads a store straight from IndexedDB, independent of the app's own code. */
export const readStore = (page: Page, store: "elements" | "assets" | "canvases" | "settings" | "trash") =>
  page.evaluate(
    (name) =>
      new Promise<any[]>((resolve, reject) => {
        const open = indexedDB.open("kept");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const all = db.transaction(name).objectStore(name).getAll();
          all.onsuccess = () => {
            db.close();
            resolve(all.result.map((r: any) => (r.blob ? { ...r, blob: { isBlob: r.blob instanceof Blob, size: r.blob.size } } : r)));
          };
        };
      }),
    store,
  );

export const saved = async (page: Page) => {
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
};

export async function showTools(page: Page) {
  const back = page.getByRole("button", { name: "Back to the tools" });
  // It can be gone in between, when another canvas opens.
  if (await back.isVisible()) await back.click({ timeout: 2000 }).catch(() => {});
}

/** The tools make room for the actions while something is selected. */
export async function tool(page: Page, name: string) {
  await showTools(page);
  const button = page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name });
  // Some are in the menu, more of them in low windows.
  if (!(await button.isVisible())) await page.getByRole("button", { name: "More tools" }).click();
  await button.or(page.getByRole("button", { name, exact: true })).first().click();
}

export async function addNote(page: Page, x: number, y: number, text: string) {
  await tool(page, "Add note");
  await page.mouse.click(x, y);
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
}

export async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 8 });
  await page.mouse.up();
}

export const frame = async (page: Page) => (await page.getByTestId("selection").boundingBox())!;

/** Colour on screen, after everything has been drawn together. */
export async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  const png = (await page.screenshot({ clip: { x, y, width: 1, height: 1 } })).toString("base64");
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const g = new OffscreenCanvas(1, 1).getContext("2d")!;
    g.drawImage(bitmap, 0, 0);
    return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, png);
}

export async function importFile(page: Page, file: Parameters<import("@playwright/test").FileChooser["setFiles"]>[0]) {
  await page.getByRole("button", { name: "Backup and export" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import Backup" }).click();
  await (await chooser).setFiles(file);
}

export async function newCanvas(page: Page) {
  await page.getByRole("button", { name: "Workspace and canvases" }).click();
  await page.getByRole("button", { name: "New canvas" }).click();
}

export async function openCanvas(page: Page, name: string) {
  await page.getByRole("button", { name: "Workspace and canvases" }).click();
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.getByTestId("canvas-name")).toHaveText(name);
}
