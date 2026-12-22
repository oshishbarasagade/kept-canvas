import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { backupFileName, createBackup, readBackup, restoreBackup } from "@/lib/backup";
import type { WorkspaceDB } from "@/lib/db";
import { type CanvasInfo, DEFAULT_SETTINGS, type Settings } from "@/lib/types";
import { asset, bytes, freshDb, media, note } from "./helpers";

const settings: Settings = { ...DEFAULT_SETTINGS, workspaceName: "Studio", currentCanvasId: "c2" };
const canvases: CanvasInfo[] = [
  { id: "c1", name: "Trip", createdAt: 1, viewport: { x: 1, y: 2, zoom: 0.5 } },
  { id: "c2", name: "Empty", createdAt: 2, viewport: { x: 0, y: 0, zoom: 1 } },
];
const elements = [
  note("n", { text: "Zeile 1\nこんにちは", color: "sage" }),
  media("i", "pic", { x: -300.5 }),
  media("v", "clip", { type: "video" }),
];
let db: WorkspaceDB;

async function seed() {
  const source = freshDb();
  await source.elements.bulkPut(elements);
  await source.assets.bulkPut([asset("pic"), asset("clip", "video"), asset("orphan")]);
  return source;
}

async function makeBackup(change?: (zip: JSZip) => void | Promise<void>) {
  const { blob } = await createBackup(await seed(), elements, canvases, settings);
  if (!change) return blob;
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  await change(zip);
  return new Blob([await zip.generateAsync({ type: "arraybuffer" })]);
}

const editJson = (name: string, edit: (value: any) => void) => async (zip: JSZip) => {
  const value = JSON.parse(await zip.file(name)!.async("string"));
  edit(value);
  zip.file(name, JSON.stringify(value));
};

const contents = async (d: WorkspaceDB) => ({
  elements: await d.elements.toArray(),
  assets: await d.assets.toCollection().primaryKeys(),
  canvases: await d.canvases.toArray(),
  settings: await d.settings.toArray(),
});

beforeEach(() => {
  vi.restoreAllMocks();
  db = freshDb();
});

describe("export", () => {
  it("creates the documented archive", async () => {
    const zip = await JSZip.loadAsync(await (await makeBackup()).arrayBuffer());
    const files = Object.values(zip.files).filter((f) => !f.dir).map((f) => f.name).sort();
    expect(files).toEqual(["assets/images/pic.png", "assets/videos/clip.webm", "canvases.json", "elements.json", "manifest.json", "settings.json"]);
    const manifest = JSON.parse(await zip.file("manifest.json")!.async("string"));
    expect(manifest).toMatchObject({ format: "kept-backup", schemaVersion: 5, counts: { canvases: 2, elements: 3, images: 1, videos: 1 } });
  });

  it("leaves out items whose media is gone, and says so", async () => {
    const { skipped, blob } = await createBackup(await seed(), [...elements, media("x", "lost")], canvases, settings);
    expect(skipped).toBe(1);
    expect((await readBackup(blob)).elements).toHaveLength(3);
  });

  it("names the file after the workspace", () => {
    expect(backupFileName("  Mood / Board ", new Date(2026, 0, 5, 12))).toBe("mood-board-2026-01-05.zip");
    expect(backupFileName("***", new Date(2026, 0, 5, 12))).toBe("workspace-2026-01-05.zip");
  });
});

describe("import", () => {
  it("restores an identical workspace", async () => {
    await restoreBackup(db, await readBackup(await makeBackup()), "replace");
    const restored = await contents(db);
    expect(restored.elements).toEqual([...elements].sort((a, b) => (a.id < b.id ? -1 : 1)));
    expect(restored.assets).toEqual(["clip", "pic"]);
    expect(restored.canvases).toEqual(canvases);
    expect(Object.fromEntries(restored.settings.map((r) => [r.key, r.value]))).toEqual(settings);
    const clip = (await db.assets.get("clip"))!;
    expect(await clip.blob.arrayBuffer()).toEqual(await asset("clip", "video").blob.arrayBuffer());
  });

  it("adds without touching existing items, and skips duplicates", async () => {
    await db.elements.bulkPut([note("n", { text: "edited since" }), note("mine", { z: 40 })]);
    const backup = await readBackup(await makeBackup());
    await db.canvases.put({ ...canvases[0]!, name: "Renamed" });
    const first = await restoreBackup(db, backup, "merge");
    expect([first.added.length, first.skipped]).toEqual([2, 1]);
    expect((await db.canvases.toArray()).map((c) => c.name)).toEqual(["Renamed", "Empty"]);
    expect(await db.elements.get("n")).toMatchObject({ text: "edited since" });
    expect((await db.elements.get("i"))!.z).toBeGreaterThan(40);
    const second = await restoreBackup(db, backup, "merge");
    expect([second.added.length, second.skipped]).toEqual([0, 3]);
    expect(await db.elements.count()).toBe(4);
    expect(await db.assets.count()).toBe(2);
  });

  it("never replaces different media that has the same id", async () => {
    await db.assets.put(asset("pic", "image", Uint8Array.from([...bytes("\x89PNG"), 1])));
    await db.elements.put(media("other", "pic"));
    await restoreBackup(db, await readBackup(await makeBackup()), "merge");
    expect((await db.assets.get("pic"))!.size).toBe(5);
    const added = (await db.elements.get("i")) as { assetId: string };
    expect(added.assetId).not.toBe("pic");
    expect((await db.assets.get(added.assetId))!.size).toBe(asset("pic").size);
  });

  it.each(["merge", "replace"] as const)("changes nothing if writing fails halfway (%s)", async (mode) => {
    await db.elements.put(note("mine"));
    const before = await contents(db);
    const backup = await readBackup(await makeBackup());
    vi.spyOn(db.elements, "bulkPut").mockRejectedValueOnce(new DOMException("full", "QuotaExceededError"));
    await expect(restoreBackup(db, backup, mode)).rejects.toThrow();
    expect(await contents(db)).toEqual(before);
  });

  it.each<[string, RegExp, (zip: JSZip) => void | Promise<void>]>([
    ["a foreign ZIP", /manifest\.json is missing/, (z) => void z.remove("manifest.json")],
    ["another format", /isn’t a Kept backup/, editJson("manifest.json", (m) => { m.format = "x"; })],
    ["a newer version", /newer version/, editJson("manifest.json", (m) => { m.schemaVersion = 6; })],
    ["missing elements", /elements\.json is missing/, (z) => void z.remove("elements.json")],
    ["broken JSON", /can’t be read/, (z) => void z.file("elements.json", "{")],
    ["a missing media file", /incomplete/, (z) => void z.remove("assets/images/pic.png")],
    ["a swapped media file", /isn’t a valid media file/, (z) => void z.file("assets/images/pic.png", "<script>")],
    ["an item without its asset", /missing some of its media/, editJson("manifest.json", (m) => { m.assets.pop(); })],
    ["an invalid position", /invalid canvas item/, editJson("elements.json", (e) => { e[0].x = null; })],
    ["an item on an unknown canvas", /unknown canvas/, editJson("elements.json", (e) => { e[0].canvasId = "nope"; })],
    ["a missing canvas list", /canvases\.json is missing/, (z) => void z.remove("canvases.json")],
    ["an invalid canvas", /list of canvases/, editJson("canvases.json", (c) => { delete c[0].id; })],
    ["an unknown item type", /invalid canvas item/, editJson("elements.json", (e) => { e[0].type = "script"; })],
    ["duplicate ids", /same item twice/, editJson("elements.json", (e) => { e.push(e[0]); })],
  ])("rejects %s", async (_, message, change) => {
    await expect(readBackup(await makeBackup(change))).rejects.toThrow(message);
  });

  it("still reads backups from before there were several canvases", async () => {
    const blob = await makeBackup(async (zip) => {
      zip.remove("canvases.json");
      await editJson("manifest.json", (m) => { m.schemaVersion = 1; })(zip);
      await editJson("elements.json", (els) => { for (const el of els) delete el.canvasId; })(zip);
      zip.file("settings.json", JSON.stringify({ workspaceName: "Old", canvasName: "Solo", wheelMode: "zoom", viewport: { x: 7, y: 8, zoom: 2 } }));
    });
    const backup = await readBackup(blob);
    expect(backup.canvases).toEqual([{ id: "main", name: "Solo", createdAt: 0, viewport: { x: 7, y: 8, zoom: 2 } }]);
    expect(backup.elements.every((el) => el.canvasId === "main")).toBe(true);
    expect(backup.settings).toMatchObject({ workspaceName: "Old", wheelMode: "zoom" });
  });

  it("rejects files that are not archives, or were cut off", async () => {
    await expect(readBackup(new Blob(["hello"]))).rejects.toThrow(/valid ZIP/);
    const blob = await makeBackup();
    await expect(readBackup(blob.slice(0, blob.size / 2))).rejects.toThrow(/valid ZIP/);
  });
});
