import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import {
  type AssetEntry,
  FORMAT,
  type Manifest,
  parseCanvases,
  parseElement,
  parseName,
  parseSettings,
  parseViewport,
  SCHEMA_VERSION,
} from "../lib/backup";
import { centerOf, contains } from "../lib/geometry";
import {
  type CanvasElement,
  type CanvasInfo,
  FIRST_CANVAS_ID,
  hasAsset,
  type Settings,
  textOf,
} from "../lib/types";

/** Reads the folder that the app keeps up to date. Nothing in here ever writes to it. */

/** Something the user can fix. The message goes to Claude as it is. */
export class ProblemError extends Error {}

export type Media = AssetEntry & { file: string };

export type Workspace = {
  folder: string;
  updatedAt: string;
  canvases: CanvasInfo[];
  elements: CanvasElement[];
  settings: Settings;
  media: Map<string, Media>;
  /** Items that could not be read. */
  skipped: number;
};

const CONNECT =
  "In Kept, open Settings → Folder & Workspace → Connect a folder, and give this server the same folder.";

const isMissing = (error: unknown) =>
  ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException)?.code ?? "");

async function readJson(folder: string, name: string): Promise<unknown> {
  return JSON.parse(await readFile(join(folder, name), "utf8"));
}

async function manifestIn(folder: string): Promise<Manifest | null> {
  try {
    const manifest = (await readJson(folder, "manifest.json")) as Manifest;
    return manifest?.format === FORMAT ? manifest : null;
  } catch (error) {
    if (isMissing(error) || error instanceof SyntaxError) return null;
    throw error;
  }
}

/** The app puts its files into a folder of their own if the chosen one was not empty. */
async function locate(chosen: string): Promise<string> {
  if (!chosen) throw new ProblemError(`No Kept folder is set. ${CONNECT}`);
  const root = resolve(chosen);
  if (!(await stat(root).catch(() => null))?.isDirectory()) {
    throw new ProblemError(`The folder “${root}” doesn’t exist. ${CONNECT}`);
  }
  if (await manifestIn(root)) return root;
  const found: string[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isDirectory() && (await manifestIn(join(root, entry.name)))) found.push(join(root, entry.name));
  }
  if (found.length === 1) return found[0]!;
  if (found.length) {
    throw new ProblemError(`There are several Kept workspaces in “${root}”. Choose one: ${found.join(", ")}`);
  }
  throw new ProblemError(`There is no Kept workspace in “${root}”. ${CONNECT}`);
}

/** A damaged or changed manifest must not lead to files elsewhere on this computer. */
async function fileInside(folder: string, path: string): Promise<string | null> {
  try {
    const file = await realpath(resolve(folder, path));
    const inside = relative(await realpath(folder), file);
    return inside && !inside.startsWith("..") && !isAbsolute(inside) ? file : null;
  } catch {
    return null;
  }
}

async function read(folder: string): Promise<Workspace | null> {
  const manifest = await manifestIn(folder);
  if (!manifest) return null;
  if (manifest.schemaVersion > SCHEMA_VERSION) {
    throw new ProblemError("This folder was written by a newer version of Kept. Update the Kept MCP server.");
  }
  const single = manifest.schemaVersion < 2;
  const rawElements = await readJson(folder, "elements.json");
  const rawSettings = await readJson(folder, "settings.json");
  const old = (rawSettings ?? {}) as Record<string, unknown>;
  const canvases = single
    ? [{ id: FIRST_CANVAS_ID, name: parseName(old.canvasName), createdAt: 0, viewport: parseViewport(old.viewport) }]
    : parseCanvases(await readJson(folder, "canvases.json"));
  // The manifest is written last. If it changed meanwhile, the files may not belong together.
  if ((await manifestIn(folder))?.revision !== manifest.revision) return null;

  const media = new Map<string, Media>();
  for (const entry of Array.isArray(manifest.assets) ? manifest.assets : []) {
    const file = typeof entry?.path === "string" ? await fileInside(folder, entry.path) : null;
    if (file) media.set(entry.id, { ...entry, name: String(entry.name ?? basename(file)), file });
  }
  const known = new Set(canvases.map((c) => c.id));
  const elements: CanvasElement[] = [];
  let skipped = 0;
  for (const raw of Array.isArray(rawElements) ? rawElements : []) {
    try {
      const el = parseElement(raw, (id) => media.get(id)?.kind, single ? FIRST_CANVAS_ID : undefined);
      if (!known.has(el.canvasId)) throw new Error("Unknown canvas");
      elements.push(el);
    } catch {
      skipped++;
    }
  }
  return {
    folder,
    updatedAt: String(manifest.createdAt ?? ""),
    canvases,
    elements,
    settings: parseSettings(rawSettings),
    media,
    skipped,
  };
}

/** Read again for every question, so the answers are never old. */
export async function openWorkspace(chosen: string): Promise<Workspace> {
  const folder = await locate(chosen);
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      const workspace = await read(folder);
      if (workspace) return workspace;
    } catch (error) {
      if (error instanceof ProblemError) throw error;
      if (attempt === 9) throw new ProblemError(`The Kept folder can’t be read: ${(error as Error).message}`);
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new ProblemError("Kept is updating the folder right now. Try again in a moment.");
}

export const shortId = (id: string) => id.slice(0, 8);

export function currentCanvas(ws: Workspace): CanvasInfo {
  return ws.canvases.find((c) => c.id === ws.settings.currentCanvasId) ?? ws.canvases[0]!;
}

/** Finds a canvas by name or id. Without either, it is the one open in the app. */
export function findCanvas(ws: Workspace, wanted?: string): CanvasInfo {
  if (!wanted?.trim()) return currentCanvas(ws);
  const query = wanted.trim().toLowerCase();
  const exact = ws.canvases.filter((c) => c.id === wanted.trim() || c.name.toLowerCase() === query);
  const matches = exact.length ? exact : ws.canvases.filter((c) => c.id.startsWith(query) || c.name.toLowerCase().includes(query));
  if (matches.length === 1) return matches[0]!;
  const list = (matches.length ? matches : ws.canvases).map((c) => `“${c.name}” [${shortId(c.id)}]`).join(", ");
  throw new ProblemError(
    matches.length ? `Several canvases match “${wanted}”: ${list}. Use the id.` : `There is no canvas “${wanted}”. Canvases: ${list}`,
  );
}

export const nameOf = (ws: Workspace, el: CanvasElement) =>
  (hasAsset(el) && ws.media.get(el.assetId)?.name) || textOf(el).split("\n")[0]!.slice(0, 60);

/** Finds an item by its id, the start of its id, or its name. */
export function findItem<T extends CanvasElement>(
  ws: Workspace,
  wanted: string,
  accepts: (el: CanvasElement) => el is T,
  what: string,
): T {
  const query = wanted.trim().toLowerCase();
  const candidates = ws.elements.filter(accepts);
  const byId = query.length >= 4 ? candidates.filter((el) => el.id.toLowerCase().startsWith(query)) : [];
  const byName = (test: (name: string) => boolean) => candidates.filter((el) => test(nameOf(ws, el).toLowerCase()));
  const exact = byId.length ? byId : byName((name) => name === query);
  const matches = exact.length || !query ? exact : byName((name) => name.includes(query));
  if (matches.length === 1) return matches[0]!;
  if (!matches.length) throw new ProblemError(`There is no ${what} “${wanted}”. Use find_items to get its id.`);
  const list = matches.slice(0, 20).map((el) => `${nameOf(ws, el)} [${shortId(el.id)}]`).join(", ");
  throw new ProblemError(`Several items match “${wanted}”: ${list}. Use the id.`);
}

/** The smallest frame around the middle of an item, as in the app. */
export function frameOf(el: CanvasElement, elements: CanvasElement[]) {
  const area = (e: CanvasElement) => e.width * e.height;
  return elements
    .flatMap((f) => (f.type === "frame" && f.id !== el.id && f.canvasId === el.canvasId ? [f] : []))
    .filter((f) => contains(f, centerOf(el)) && (el.type !== "frame" || area(f) > area(el)))
    .sort((a, b) => area(a) - area(b))[0];
}
