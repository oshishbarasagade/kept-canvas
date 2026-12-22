import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadElements, loadWorkspace, purgeUnusedAssets, saveMedia, WorkspaceDB } from "@/lib/db";
import { createSaver, type SaveStatus } from "@/lib/saver";
import { DEFAULT_SETTINGS } from "@/lib/types";
import { asset, freshDb, media, note } from "./helpers";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function setup(options = {}) {
  const db = freshDb();
  const log: SaveStatus[] = [];
  const saver = createSaver({ db, onStatus: (s) => log.push(s), delay: 30, maxWait: 120, retryDelay: 40, ...options });
  return { db, saver, log };
}

afterEach(() => vi.restoreAllMocks());

describe("autosave", () => {
  it("writes once after the changes stop", async () => {
    const { db, saver, log } = setup();
    const write = vi.spyOn(db.elements, "bulkPut");
    for (let x = 0; x < 20; x++) saver.queue({ a: note("a", { x }) });
    expect(write).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(log.at(-1)).toBe("saved"));
    expect(write).toHaveBeenCalledTimes(1);
    expect((await db.elements.get("a"))!.x).toBe(19);
  });

  it("also saves during a long uninterrupted drag, in batches", async () => {
    const { db, saver } = setup();
    const write = vi.spyOn(db.elements, "bulkPut");
    for (let x = 0; x < 30; x++) {
      saver.queue({ a: note("a", { x }) });
      await wait(10);
    }
    expect(write.mock.calls.length).toBeGreaterThan(0);
    expect(write.mock.calls.length).toBeLessThan(8);
  });

  it("reports saved only when the data is in the database", async () => {
    const { db, saver, log } = setup();
    saver.queue({ a: note("a") }, true);
    expect(log).toEqual(["saving"]);
    expect(await db.elements.count()).toBe(0);
    await saver.flush();
    expect(log.at(-1)).toBe("saved");
    expect(await db.elements.count()).toBe(1);
  });

  it("keeps failed changes, reports the failure and retries", async () => {
    const { db, saver, log } = setup();
    vi.spyOn(db.elements, "bulkPut").mockRejectedValueOnce(new DOMException("full", "QuotaExceededError"));
    saver.queue({ a: note("a"), b: null });
    await vi.waitFor(() => expect(log.at(-1)).toBe("error"));
    expect(saver.isDirty()).toBe(true);
    expect(log).not.toContain("saved");
    // Further edits do not hide the failure.
    saver.queue({ c: note("c") });
    expect(log.at(-1)).toBe("error");
    await vi.waitFor(() => expect(log.at(-1)).toBe("saved"));
    expect((await db.elements.toArray()).map((e) => e.id)).toEqual(["a", "c"]);
  });

  it("does not let an older failed write replace a newer change", async () => {
    const { db, saver } = setup({ retryDelay: 10_000 });
    let fail!: (e: Error) => void;
    vi.spyOn(db.elements, "bulkPut").mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }) as never);
    const first = saver.queue({ a: note("a", { x: 1 }) }, true);
    void first;
    await vi.waitFor(() => expect(fail).toBeDefined());
    saver.queue({ a: note("a", { x: 2 }) });
    fail(new Error("disk"));
    await wait(5);
    await saver.flush();
    await saver.flush();
    expect((await db.elements.get("a"))!.x).toBe(2);
  });

  it("sends everything at once when the page closes, including a write in progress", async () => {
    const { db, saver } = setup({ delay: 10_000 });
    await db.elements.put(note("gone"));
    vi.spyOn(db.elements, "bulkPut").mockImplementationOnce(() => new Promise(() => {}) as never);
    saver.queue({ a: note("a", { x: 1 }), b: note("b") }, true);
    saver.queue({ a: note("a", { x: 2 }), gone: null });
    const commit = vi.spyOn(IDBTransaction.prototype, "commit");
    saver.flushOnExit();
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("writes elements and settings together or not at all", async () => {
    const { db, saver } = setup({ retryDelay: 10_000 });
    vi.spyOn(db.settings, "bulkPut").mockRejectedValueOnce(new Error("disk"));
    saver.queue({ a: note("a") });
    saver.queueSettings({ workspaceName: "Trip" });
    expect(await saver.flush()).toBe(false);
    expect(await db.elements.count()).toBe(0);
    expect(await saver.flush()).toBe(true);
    expect((await loadWorkspace(db)).settings.workspaceName).toBe("Trip");
  });
});

describe("media storage", () => {
  it("stores the original file as a Blob", async () => {
    const db = freshDb();
    const original = asset("pic");
    await saveMedia(db, original, media("i", "pic"));
    const stored = (await db.assets.get("pic"))!;
    expect(stored.blob).toBeInstanceOf(Blob);
    expect(await stored.blob.arrayBuffer()).toEqual(await original.blob.arrayBuffer());
  });

  it("stores neither file nor element if one of them fails", async () => {
    const db = freshDb();
    vi.spyOn(db.elements, "put").mockRejectedValueOnce(new Error("disk"));
    await expect(saveMedia(db, asset("pic"), media("i", "pic"))).rejects.toThrow();
    expect(await db.assets.count()).toBe(0);
    expect(await db.elements.count()).toBe(0);
  });

  it("removes only media that nothing uses", async () => {
    const db = freshDb();
    await saveMedia(db, asset("used"), media("i", "used"));
    await db.assets.put(asset("unused"));
    expect(await purgeUnusedAssets(db)).toBe(1);
    expect(await db.assets.toCollection().primaryKeys()).toEqual(["used"]);
  });
});

describe("trash", () => {
  it("takes over deleted items with the same write, and gives them back", async () => {
    const { db, saver } = setup();
    saver.queue({ a: note("a") });
    await saver.flush();
    saver.queueTrash([note("a")]);
    saver.queue({ a: null });
    await saver.flush();
    expect(await db.elements.count()).toBe(0);
    expect(await db.trash.get("a")).toMatchObject({ element: { id: "a" } });
    saver.queue({ a: note("a") });
    await saver.flush();
    expect(await db.trash.count()).toBe(0);
  });

  it("keeps files that only the trash still needs", async () => {
    const db = freshDb();
    await db.assets.put(asset("pic"));
    await db.trash.put({ id: "m", deletedAt: 1, element: media("m", "pic") });
    expect(await purgeUnusedAssets(db)).toBe(0);
    await db.trash.clear();
    expect(await purgeUnusedAssets(db)).toBe(1);
  });
});

describe("loading", () => {
  it("creates a first canvas for a new workspace, once", async () => {
    const db = freshDb();
    const first = await loadWorkspace(db);
    expect(first.canvases).toMatchObject([{ name: "My Canvas" }]);
    expect((await loadWorkspace(db)).canvas.id).toBe(first.canvas.id);
  });

  it("opens the last canvas with only its own items", async () => {
    const db = freshDb();
    const canvas = (id: string, createdAt: number) => ({ id, name: id, createdAt, viewport: { x: 1, y: 2, zoom: 1 } });
    await db.canvases.bulkPut([canvas("c2", 2), canvas("c1", 1)]);
    await db.elements.bulkPut([note("a"), note("b", { canvasId: "c2" })]);
    await db.settings.bulkPut([{ key: "currentCanvasId", value: "c2" }, { key: "unknown", value: 1 }]);
    const { canvases, canvas: current, elements, settings } = await loadWorkspace(db);
    expect(canvases.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(current.id).toBe("c2");
    expect(elements.map((e) => e.id)).toEqual(["b"]);
    expect(settings).toEqual({ ...DEFAULT_SETTINGS, currentCanvasId: "c2" });
  });

  it("upgrades a workspace from before there were several canvases", async () => {
    const name = "upgrade-test";
    const old = new Dexie(name);
    old.version(1).stores({ elements: "id, assetId", assets: "id", settings: "key" });
    const { canvasId: _, ...legacy } = note("a", { text: "from version 1" });
    await old.table("elements").add(legacy);
    await old.table("assets").add(asset("pic"));
    await old.table("settings").bulkAdd([
      { key: "canvasName", value: "Trip" },
      { key: "workspaceName", value: "Studio" },
      { key: "viewport", value: { x: 5, y: 6, zoom: 2 } },
    ]);
    old.close();

    const db = new WorkspaceDB(name);
    const { canvas, elements, settings } = await loadWorkspace(db);
    expect(canvas).toEqual({ id: "main", name: "Trip", createdAt: 0, viewport: { x: 5, y: 6, zoom: 2 } });
    expect(elements).toEqual([{ ...legacy, canvasId: "main" }]);
    expect(settings.workspaceName).toBe("Studio");
    expect(await db.assets.count()).toBe(1);
    expect(await loadElements(db, "main")).toHaveLength(1);
  });
});
