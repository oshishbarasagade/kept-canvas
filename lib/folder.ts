import {
  type AssetEntry,
  assetFolder,
  type Backup,
  type BackupSource,
  createManifest,
  FORMAT,
  type Manifest,
  parseBackup,
} from "./backup";
import type { WorkspaceDB } from "./db";
import { EXTENSIONS } from "./media";
import type { AssetMeta } from "./types";
import { hasAsset } from "./types";
import { withStored } from "./backup";

type Dir = FileSystemDirectoryHandle;

const isMissing = (error: unknown) =>
  error instanceof DOMException && (error.name === "NotFoundError" || error.name === "TypeMismatchError");

async function locate(root: Dir, path: string, create = false): Promise<{ dir: Dir; name: string }> {
  const parts = path.split("/");
  const name = parts.pop()!;
  let dir = root;
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create });
  return { dir, name };
}

async function readFile(root: Dir, path: string): Promise<File | null> {
  try {
    const { dir, name } = await locate(root, path);
    return await (await dir.getFileHandle(name)).getFile();
  } catch (error) {
    if (isMissing(error) || error instanceof TypeError) return null;
    throw error;
  }
}

/** The browser writes to a temporary file first, so a file is always old or new, never half. */
async function writeFile(root: Dir, path: string, data: Blob | string) {
  const { dir, name } = await locate(root, path, true);
  const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
  try {
    await writable.write(data);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
}

async function removeFile(root: Dir, path: string) {
  try {
    const { dir, name } = await locate(root, path);
    await dir.removeEntry(name);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

/** The manifest of a Kept workspace in this folder, or null if there is none. */
export async function readManifest(root: Dir): Promise<Manifest | null> {
  const file = await readFile(root, "manifest.json");
  if (!file) return null;
  try {
    const manifest = JSON.parse(await file.text()) as Manifest;
    return manifest?.format === FORMAT ? manifest : null;
  } catch {
    return null;
  }
}

export function readFolder(root: Dir): Promise<Backup> {
  const source: BackupSource = {
    text: async (path) => (await readFile(root, path))?.text() ?? null,
    blob: (path) => readFile(root, path),
  };
  return parseBackup(source);
}

const cleanName = (name: string) =>
  name
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ")
    .replace(/[. ]+$/, "")
    .trim()
    .slice(0, 60) || "Workspace";

/**
 * Picks the place for the workspace: the chosen folder if it is empty or already holds one,
 * otherwise a new folder inside it. Files that belong to something else are never touched.
 */
export async function chooseHome(picked: Dir, workspaceName: string): Promise<Dir> {
  const usable = async (dir: Dir) => {
    if (await readManifest(dir)) return true;
    for await (const _ of dir.values()) return false;
    return true;
  };
  if (await usable(picked)) return picked;
  const base = cleanName(workspaceName);
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base} ${n}`;
    try {
      const dir = await picked.getDirectoryHandle(name, { create: true });
      if (await usable(dir)) return dir;
    } catch (error) {
      if (!isMissing(error)) throw error; // A file has this name. Try the next one.
    }
  }
}

/** Readable names, made unique by a part of the id: "beach-1f3c9a2b.jpg". */
function assetPath(asset: AssetMeta) {
  const base = cleanName(asset.name.replace(/\.[^.]*$/, ""));
  return `${assetFolder(asset.kind)}/${base}-${asset.id.slice(0, 8)}.${EXTENSIONS[asset.mime] ?? "bin"}`;
}

export class FolderConflict extends Error {}

/**
 * Brings the folder up to date with the database. New media goes first and old media last,
 * so that the files listed in the folder are there at any time.
 */
export async function writeFolder(
  database: WorkspaceDB,
  root: Dir,
  knownRevisions: string[],
  onRevision: (revisions: string[]) => Promise<unknown>,
) {
  const previous = await readManifest(root);
  if (previous && !knownRevisions.includes(previous.revision ?? "")) throw new FolderConflict();

  const { elements, canvases, settings } = await database.transaction(
    "r",
    database.elements,
    database.canvases,
    database.settings,
    async () => ({
      elements: await database.elements.toArray(),
      canvases: await database.canvases.toArray(),
      settings: await database.settings.toArray(),
    }),
  );

  const written = new Map((previous?.assets ?? []).map((a) => [a.id, a]));
  const entries: AssetEntry[] = [];
  for (const id of new Set(elements.filter(hasAsset).map((el) => el.assetId))) {
    const old = written.get(id);
    if (old && (await readFile(root, old.path))?.size === old.size) {
      entries.push(old);
      continue;
    }
    const asset = await database.assets.get(id);
    if (!asset) continue;
    const { blob, ...meta } = asset;
    const entry = { ...meta, size: blob.size, path: assetPath(meta) };
    await writeFile(root, entry.path, blob);
    entries.push(entry);
  }
  const stored = new Set(entries.map((a) => a.id));
  const kept = withStored(elements, stored);

  const revision = crypto.randomUUID();
  // Remember both: if this stops halfway, either one is still recognised as our own.
  await onRevision(previous?.revision ? [previous.revision, revision] : [revision]);
  const json = (value: unknown) => JSON.stringify(value, null, 2);
  await writeFile(root, "elements.json", json(kept));
  await writeFile(root, "canvases.json", json(canvases));
  await writeFile(root, "settings.json", json(Object.fromEntries(settings.map((r) => [r.key, r.value]))));
  await writeFile(root, "manifest.json", json({ ...createManifest(kept, canvases, entries), revision }));

  // Only files that this app has listed as its own are ever deleted.
  const paths = new Set(entries.map((a) => a.path));
  for (const old of written.values()) if (!paths.has(old.path)) await removeFile(root, old.path);
}

