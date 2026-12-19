import type JSZipType from "jszip";
import type { WorkspaceDB } from "./db";
import { EXTENSIONS, sniff } from "./media";
import {
  type Asset,
  type AssetMeta,
  type CanvasElement,
  type Changes,
  DEFAULT_SETTINGS,
  isMedia,
  type Settings,
} from "./types";

export const FORMAT = "kept-backup";
export const SCHEMA_VERSION = 1;
/** JSZip builds archives in memory, and browsers cap a single buffer near 2 GB. */
export const MAX_BACKUP_BYTES = 1.7 * 1024 ** 3;

type AssetEntry = AssetMeta & { path: string };

type Manifest = {
  format: typeof FORMAT;
  schemaVersion: number;
  createdAt: string;
  counts: { elements: number; images: number; videos: number };
  assets: AssetEntry[];
};

export type Backup = {
  createdAt: string;
  elements: CanvasElement[];
  settings: Settings;
  assets: Asset[];
};

export class BackupError extends Error {}

const loadZip = async () => (await import("jszip")).default;

export async function createBackup(
  db: WorkspaceDB,
  elements: CanvasElement[],
  settings: Settings,
): Promise<{ blob: Blob; skipped: number }> {
  const JSZip = await loadZip();
  const zip = new JSZip();
  const entries: AssetEntry[] = [];
  const stored = new Set<string>();
  let total = 0;

  for (const id of new Set(elements.filter(isMedia).map((el) => el.assetId))) {
    const asset = await db.assets.get(id);
    // Opening the blob proves the browser still has the data behind it.
    const readable = asset && (await asset.blob.slice(0, 1).arrayBuffer().then(() => true, () => false));
    if (!asset || !readable) continue;
    total += asset.blob.size;
    if (total > MAX_BACKUP_BYTES) {
      throw new BackupError(
        "This workspace holds more than 1.7 GB of media, which is too large for one backup file.",
      );
    }
    const { blob, ...meta } = asset;
    const path = `assets/${asset.kind}s/${id}.${EXTENSIONS[asset.mime] ?? "bin"}`;
    entries.push({ ...meta, size: blob.size, path });
    stored.add(id);
    // Media is compressed already, so it is stored as it is. Files are read one after the
    // other, because browsers fail to read many large ones at the same time.
    zip.file(path, await blob.arrayBuffer(), { compression: "STORE" });
  }

  const kept = elements.filter((el) => !isMedia(el) || stored.has(el.assetId));
  const manifest: Manifest = {
    format: FORMAT,
    schemaVersion: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    counts: {
      elements: kept.length,
      images: entries.filter((a) => a.kind === "image").length,
      videos: entries.filter((a) => a.kind === "video").length,
    },
    assets: entries,
  };
  const json = (value: unknown) => JSON.stringify(value, null, 2);
  zip.file("manifest.json", json(manifest));
  zip.file("elements.json", json(kept));
  zip.file("settings.json", json(settings));
  zip.folder("assets/images");
  zip.folder("assets/videos");

  return { blob: await toBlob(zip), skipped: elements.length - kept.length };
}

/** Not part of JSZip's types. It delivers the archive in pieces instead of all at once. */
type ZipStream = {
  on(event: "data", callback: (chunk: Uint8Array<ArrayBuffer>) => void): ZipStream;
  on(event: "error", callback: (error: Error) => void): ZipStream;
  on(event: "end", callback: () => void): ZipStream;
  resume(): void;
};

const PART_BYTES = 32 * 1024 ** 2;

/** Hands the archive to the browser bit by bit, which can then keep it on disk. */
function toBlob(zip: JSZipType): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const parts: Blob[] = [];
    let chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    const flush = () => {
      parts.push(new Blob(chunks));
      chunks = [];
      size = 0;
    };
    const options = { type: "uint8array", compression: "DEFLATE" };
    (zip as unknown as { generateInternalStream(o: typeof options): ZipStream })
      .generateInternalStream(options)
      .on("data", (chunk) => {
        chunks.push(chunk);
        size += chunk.byteLength;
        if (size >= PART_BYTES) flush();
      })
      .on("error", reject)
      .on("end", () => {
        flush();
        resolve(new Blob(parts, { type: "application/zip" }));
      })
      .resume();
  });
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isPositive = (v: unknown): v is number => isNumber(v) && v > 0;
const isId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v);

function parseElement(raw: unknown, assets: Map<string, Asset>): CanvasElement {
  const bad = new BackupError("This backup contains an invalid canvas item, so nothing was imported.");
  if (!isObject(raw)) throw bad;
  const { id, x, y, width, height, z } = raw;
  if (!isId(id) || !isNumber(x) || !isNumber(y) || !isPositive(width) || !isPositive(height) || !isNumber(z)) {
    throw bad;
  }
  const base = { id, x, y, width, height, z };
  if (raw.type === "note" && typeof raw.text === "string") {
    return { ...base, type: "note", text: raw.text };
  }
  if (raw.type === "text" && typeof raw.text === "string" && isPositive(raw.fontSize)) {
    return { ...base, type: "text", text: raw.text, fontSize: raw.fontSize, autoWidth: raw.autoWidth === true };
  }
  if ((raw.type === "image" || raw.type === "video") && typeof raw.assetId === "string") {
    if (assets.get(raw.assetId)?.kind !== raw.type) {
      throw new BackupError("This backup is missing some of its media files, so nothing was imported.");
    }
    const animated = raw.animated === true ? { animated: true } : {};
    return { ...base, type: raw.type, assetId: raw.assetId, ...animated };
  }
  throw bad;
}

function parseSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS };
  if (!isObject(raw)) return s;
  if (typeof raw.workspaceName === "string") s.workspaceName = raw.workspaceName.slice(0, 60) || s.workspaceName;
  if (typeof raw.canvasName === "string") s.canvasName = raw.canvasName.slice(0, 60) || s.canvasName;
  if (raw.wheelMode === "pan" || raw.wheelMode === "zoom") s.wheelMode = raw.wheelMode;
  const v = raw.viewport;
  if (isObject(v) && isNumber(v.x) && isNumber(v.y) && isPositive(v.zoom)) {
    s.viewport = { x: v.x, y: v.y, zoom: v.zoom };
  }
  return s;
}

async function readJson(zip: JSZipType, name: string): Promise<unknown> {
  const file = zip.file(name);
  if (!file) throw new BackupError(`This file isn’t a Kept backup: ${name} is missing.`);
  try {
    return JSON.parse(await file.async("string"));
  } catch {
    throw new BackupError(`The backup is damaged: ${name} can’t be read.`);
  }
}

/** Reads and checks the whole archive. Nothing is written to the database here. */
export async function readBackup(file: Blob): Promise<Backup> {
  if (file.size > MAX_BACKUP_BYTES * 1.1) {
    throw new BackupError("This file is too large for the browser to open.");
  }
  const JSZip = await loadZip();
  let zip: JSZipType;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer(), { checkCRC32: true });
  } catch {
    throw new BackupError("This file isn’t a valid ZIP archive, or it is damaged.");
  }

  const manifest = await readJson(zip, "manifest.json");
  if (!isObject(manifest) || manifest.format !== FORMAT || !isNumber(manifest.schemaVersion)) {
    throw new BackupError("This ZIP isn’t a Kept backup.");
  }
  if (manifest.schemaVersion > SCHEMA_VERSION) {
    throw new BackupError("This backup was made with a newer version of Kept. Update the app, then try again.");
  }
  const rawElements = await readJson(zip, "elements.json");
  const rawSettings = await readJson(zip, "settings.json");
  if (!Array.isArray(rawElements) || !Array.isArray(manifest.assets)) {
    throw new BackupError("The backup is damaged: its contents have the wrong format.");
  }

  const assets = new Map<string, Asset>();
  for (const entry of manifest.assets as unknown[]) {
    if (
      !isObject(entry) ||
      !isId(entry.id) ||
      typeof entry.path !== "string" ||
      !isPositive(entry.width) ||
      !isPositive(entry.height)
    ) {
      throw new BackupError("The backup is damaged: its media list is invalid.");
    }
    const name = typeof entry.name === "string" ? entry.name.slice(0, 255) : entry.id;
    const bytes = await zip.file(entry.path)?.async("arraybuffer");
    if (!bytes) throw new BackupError(`The backup is incomplete: “${name}” is missing.`);
    const type = await sniff(new Blob([bytes]));
    if (!type || type.kind !== entry.kind || bytes.byteLength !== entry.size) {
      throw new BackupError(`The backup is damaged: “${name}” isn’t a valid media file.`);
    }
    assets.set(entry.id, {
      id: entry.id,
      kind: type.kind,
      name,
      mime: type.mime,
      size: bytes.byteLength,
      width: entry.width,
      height: entry.height,
      blob: new Blob([bytes], { type: type.mime }),
    });
  }

  const elements = rawElements.map((raw) => parseElement(raw, assets));
  if (new Set(elements.map((el) => el.id)).size !== elements.length) {
    throw new BackupError("The backup is damaged: it lists the same item twice.");
  }
  return {
    createdAt: typeof manifest.createdAt === "string" ? manifest.createdAt : "",
    elements,
    settings: parseSettings(rawSettings),
    assets: [...assets.values()],
  };
}

export type RestoreMode = "merge" | "replace";

/**
 * Writes a checked backup in a single transaction, so it lands completely or not at all.
 * - merge: adds what is missing. Items already on the canvas are never touched.
 * - replace: the canvas becomes the backup. Replaced media stays until the next launch for undo.
 */
export async function restoreBackup(
  db: WorkspaceDB,
  backup: Backup,
  mode: RestoreMode,
): Promise<{ changes: Changes; settings: Settings | null; added: number; skipped: number }> {
  return db.transaction("rw", db.elements, db.assets, db.settings, async () => {
    const current = await db.elements.toArray();
    const currentIds = new Set(current.map((el) => el.id));
    const changes: Changes = {};

    let incoming = backup.elements;
    if (mode === "merge") {
      const top = current.reduce((max, el) => Math.max(max, el.z), 0);
      incoming = incoming
        .filter((el) => !currentIds.has(el.id))
        .map((el) => ({ ...el, z: el.z + top }));
    } else {
      for (const id of currentIds) changes[id] = null;
      await db.elements.clear();
      await db.settings.bulkPut(Object.entries(backup.settings).map(([key, value]) => ({ key, value })));
    }

    const needed = new Set(incoming.filter(isMedia).map((el) => el.assetId));
    const existing = new Map(
      (await db.assets.bulkGet([...needed])).flatMap((a) => (a ? [[a.id, a] as const] : [])),
    );
    const renamed = new Map<string, string>();
    for (const asset of backup.assets) {
      if (!needed.has(asset.id)) continue;
      const same = existing.get(asset.id);
      if (same && same.size === asset.size && same.mime === asset.mime) continue;
      // A different file under a known id must not replace media that is in use.
      const id = same ? crypto.randomUUID() : asset.id;
      if (same) renamed.set(asset.id, id);
      await db.assets.put({ ...asset, id });
    }
    incoming = incoming.map((el) =>
      isMedia(el) && renamed.has(el.assetId) ? { ...el, assetId: renamed.get(el.assetId)! } : el,
    );

    await db.elements.bulkPut(incoming);
    for (const el of incoming) changes[el.id] = el;
    return {
      changes,
      settings: mode === "replace" ? backup.settings : null,
      added: incoming.length,
      skipped: backup.elements.length - incoming.length,
    };
  });
}

export function backupFileName(workspaceName: string, date = new Date()) {
  const slug = workspaceName.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  const day = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  return `${slug || "workspace"}-${day}.zip`;
}
