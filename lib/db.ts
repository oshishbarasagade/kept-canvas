import Dexie, { type Table } from "dexie";
import {
  type Asset,
  type CanvasElement,
  type CanvasInfo,
  DEFAULT_CANVAS_NAME,
  DEFAULT_SETTINGS,
  FIRST_CANVAS_ID,
  hasAsset,
  type Settings,
  type TrashRow,
  START_VIEW,
  UNSORTED_ID,
  type Viewport,
} from "./types";

export type SettingRow = { key: string; value: unknown };

export type FolderRow = {
  key: "folder";
  handle: FileSystemDirectoryHandle;
  /** Revisions this browser wrote or took over. Any other one comes from somewhere else. */
  revisions: string[];
};

export class WorkspaceDB extends Dexie {
  elements!: Table<CanvasElement, string>;
  assets!: Table<Asset, string>;
  canvases!: Table<CanvasInfo, string>;
  settings!: Table<SettingRow, string>;
  trash!: Table<TrashRow, string>;
  /** The connected folder. Kept apart from the settings, which end up in backups. */
  folder!: Table<FolderRow, "folder">;

  constructor(name = "kept") {
    // "strict" makes a transaction complete only after the data reached the disk,
    // so "Saved" is never shown for data that only exists in an OS buffer.
    super(name, { chromeTransactionDurability: "strict" });
    this.version(1).stores({
      elements: "id, assetId",
      assets: "id",
      settings: "key",
    });
    // Version 2 adds several canvases. Everything so far moves to the first one.
    this.version(2)
      .stores({ elements: "id, assetId, canvasId", canvases: "id", folder: "key" })
      .upgrade(async (tx) => {
        const settings = tx.table<SettingRow, string>("settings");
        const name = (await settings.get("canvasName"))?.value as string | undefined;
        const viewport = (await settings.get("viewport"))?.value as Viewport | undefined;
        await tx.table<CanvasInfo>("canvases").add({
          id: FIRST_CANVAS_ID,
          name: name ?? DEFAULT_CANVAS_NAME,
          createdAt: 0,
          viewport: viewport ?? START_VIEW,
        });
        await tx.table("elements").toCollection().modify({ canvasId: FIRST_CANVAS_ID });
        await settings.put({ key: "currentCanvasId", value: FIRST_CANVAS_ID });
        await settings.bulkDelete(["canvasName", "viewport"]);
      });
    this.version(3).stores({ trash: "id" });
  }
}

export const db = new WorkspaceDB();

export const newCanvas = (name: string): CanvasInfo => ({
  id: crypto.randomUUID(),
  name,
  createdAt: Date.now(),
  viewport: START_VIEW,
});

/** Canvases, settings and the items of the canvas that was open last. */
export async function loadWorkspace(database: WorkspaceDB) {
  const { elements, canvases, settings } = database;
  return database.transaction("rw", elements, canvases, settings, async () => {
    const list = (await canvases.where("id").notEqual(UNSORTED_ID).toArray()).sort((a, b) => a.createdAt - b.createdAt);
    if (!list.length) {
      list.push(newCanvas(DEFAULT_CANVAS_NAME));
      await canvases.bulkAdd(list);
    }
    const values = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
    for (const row of await settings.toArray()) if (row.key in values) values[row.key] = row.value;
    const loaded = values as Settings;
    const canvas = list.find((c) => c.id === loaded.currentCanvasId) ?? list[0]!;
    return {
      canvas,
      canvases: list,
      settings: loaded,
      elements: await loadElements(database, canvas.id),
      unsorted: await loadElements(database, UNSORTED_ID),
    };
  });
}

export const loadElements = (database: WorkspaceDB, canvasId: string) =>
  database.elements.where("canvasId").equals(canvasId).toArray();

/** Stores a media file and the element showing it together, or neither. */
export async function saveMedia(database: WorkspaceDB, asset: Asset, element: CanvasElement) {
  await database.transaction("rw", database.assets, database.elements, async () => {
    await database.assets.put(asset);
    await database.elements.put(element);
  });
}

/**
 * Deletes media that is neither used nor in the trash. Deleted media is kept while the app is open
 * so that undo works, which makes this safe only when there is no undo history.
 */
export async function purgeUnusedAssets(database: WorkspaceDB): Promise<number> {
  return database.transaction("rw", database.assets, database.elements, database.trash, async () => {
    const used = new Set<string>();
    await database.elements.each((el) => {
      if (hasAsset(el)) used.add(el.assetId);
    });
    await database.trash.each(({ element }) => {
      if (hasAsset(element)) used.add(element.assetId);
    });
    const ids = await database.assets.toCollection().primaryKeys();
    const unused = ids.filter((id) => !used.has(id));
    await database.assets.bulkDelete(unused);
    return unused.length;
  });
}

export function isQuotaError(error: unknown): boolean {
  for (let e = error as { name?: string; inner?: unknown } | undefined; e; e = e.inner as never) {
    if (e.name === "QuotaExceededError") return true;
  }
  return false;
}
