import Dexie, { type Table } from "dexie";
import { type Asset, type CanvasElement, DEFAULT_SETTINGS, isMedia, type Settings } from "./types";

export type SettingRow = { key: string; value: unknown };

export class WorkspaceDB extends Dexie {
  elements!: Table<CanvasElement, string>;
  assets!: Table<Asset, string>;
  settings!: Table<SettingRow, string>;

  constructor(name = "kept") {
    // "strict" makes a transaction complete only after the data reached the disk,
    // so "Saved" is never shown for data that only exists in an OS buffer.
    super(name, { chromeTransactionDurability: "strict" });
    this.version(1).stores({
      elements: "id, assetId",
      assets: "id",
      settings: "key",
    });
  }
}

export const db = new WorkspaceDB();

export async function loadWorkspace(database: WorkspaceDB) {
  const [elements, rows] = await database.transaction(
    "r",
    database.elements,
    database.settings,
    () => Promise.all([database.elements.toArray(), database.settings.toArray()]),
  );
  const settings = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const row of rows) if (row.key in settings) settings[row.key] = row.value;
  return { elements, settings: settings as Settings };
}

/** Stores a media file and the element showing it together, or neither. */
export async function saveMedia(database: WorkspaceDB, asset: Asset, element: CanvasElement) {
  await database.transaction("rw", database.assets, database.elements, async () => {
    await database.assets.put(asset);
    await database.elements.put(element);
  });
}

/**
 * Deletes media that no element uses. Deleted media is kept while the app is open
 * so that undo works, which makes this safe only when there is no undo history.
 */
export async function purgeUnusedAssets(database: WorkspaceDB): Promise<number> {
  return database.transaction("rw", database.assets, database.elements, async () => {
    const used = new Set<string>();
    await database.elements.each((el) => {
      if (isMedia(el)) used.add(el.assetId);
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
