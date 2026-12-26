import type JSZipType from "jszip";
import type { WorkspaceDB } from "./db";
import { EXTENSIONS, sniff } from "./media";
import { MAX_AMOUNT } from "./money";
import { DAY_MINUTES, HUES } from "./plan";
import { parseUrl } from "./url";
import {
  type Asset,
  type AssetMeta,
  type CanvasElement,
  type AssetKind,
  type CanvasInfo,
  DEFAULT_CANVAS_NAME,
  DEFAULT_SETTINGS,
  FIRST_CANVAS_ID,
  DENSITIES,
  FONT_SIZES,
  FONTS,
  hasAsset,
  isColor,
  isFile,
  type LinkPreview,
  type MoneyEntry,
  NOTE_SCALE,
  PHOTO_FILTERS,
  PLAN_ALERTS,
  type PlanDay,
  type PlanElement,
  type PlanGoal,
  type PlanHabit,
  type Point,
  type Settings,
  SHAPES,
  START_VIEW,
  THEMES,
  type Viewport,
  type Label,
  NOTE_COLORS,
  type NoteLink,
} from "./types";
import { isDay, isTime } from "./dates";
import { whenOf } from "./todo";

export const FORMAT = "kept-backup";
/**
 * Version 2 added canvases.json, version 3 audio, shapes, arrows, drawings, frames and links,
 * version 4 to-do lists.
 * Older backups can still be imported.
 */
export const SCHEMA_VERSION = 5;
/** JSZip builds archives in memory, and browsers cap a single buffer near 2 GB. */
export const MAX_BACKUP_BYTES = 1.7 * 1024 ** 3;

export type AssetEntry = AssetMeta & { path: string };

export type Manifest = {
  format: typeof FORMAT;
  schemaVersion: number;
  createdAt: string;
  /** Changes with every write to a connected folder, to notice writes by others. */
  revision?: string;
  counts: { canvases: number; elements: number; images: number; videos: number; audio: number };
  assets: AssetEntry[];
};

export type Backup = {
  createdAt: string;
  canvases: CanvasInfo[];
  elements: CanvasElement[];
  settings: Settings;
  assets: Asset[];
};

export class BackupError extends Error {}

const loadZip = async () => (await import("jszip")).default;

/** Leaves out items whose file is missing. Links only lose their picture. */
export const withStored = (elements: CanvasElement[], stored: Set<string>): CanvasElement[] =>
  elements.flatMap((el) => {
    if (!hasAsset(el) || stored.has(el.assetId)) return [el];
    if (isFile(el)) return [];
    const { assetId: _, ...link } = el;
    return [link];
  });

/** Folder for each kind of file. */
export const assetFolder = (kind: AssetKind) => (kind === "audio" ? "assets/audio" : `assets/${kind}s`);

export function createManifest(
  elements: CanvasElement[],
  canvases: CanvasInfo[],
  assets: AssetEntry[],
): Manifest {
  return {
    format: FORMAT,
    schemaVersion: SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    counts: {
      canvases: canvases.length,
      elements: elements.length,
      images: assets.filter((a) => a.kind === "image").length,
      videos: assets.filter((a) => a.kind === "video").length,
      audio: assets.filter((a) => a.kind === "audio").length,
    },
    assets,
  };
}

export async function createBackup(
  db: WorkspaceDB,
  elements: CanvasElement[],
  canvases: CanvasInfo[],
  settings: Settings,
): Promise<{ blob: Blob; skipped: number }> {
  const JSZip = await loadZip();
  const zip = new JSZip();
  const entries: AssetEntry[] = [];
  const stored = new Set<string>();
  let total = 0;

  for (const id of new Set(elements.filter(hasAsset).map((el) => el.assetId))) {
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
    const path = `${assetFolder(asset.kind)}/${id}.${EXTENSIONS[asset.mime] ?? "bin"}`;
    entries.push({ ...meta, size: blob.size, path });
    stored.add(id);
    // Media is compressed already, so it is stored as it is. Files are read one after the
    // other, because browsers fail to read many large ones at the same time.
    zip.file(path, await blob.arrayBuffer(), { compression: "STORE" });
  }

  const kept = withStored(elements, stored);
  const manifest = createManifest(kept, canvases, entries);
  const json = (value: unknown) => JSON.stringify(value, null, 2);
  zip.file("manifest.json", json(manifest));
  zip.file("canvases.json", json(canvases));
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
const isShare = (v: unknown): v is number => isNumber(v) && v >= 0 && v <= 1;
const isPoint = (v: unknown): v is Point => isObject(v) && isNumber(v.x) && isNumber(v.y);
const isId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v);

/** Everything about habits. What was done is refused if it is broken, the settings fall back to the usual ones. */
function parsePlan(raw: Record<string, unknown>, bad: Error): Pick<PlanElement, "habits" | "goals" | "days" | "light" | "evening" | "quiet"> {
  const words = (v: unknown, length: number) => (typeof v === "string" ? v.replace(/\n/g, " ").slice(0, length) : "");
  const isMinutes = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= DAY_MINUTES;
  const habits = (raw.habits as unknown[]).map((habit): PlanHabit => {
    if (!isObject(habit) || !isId(habit.id) || !isMinutes(habit.full) || !isMinutes(habit.busy) || !isDay(habit.since)) throw bad;
    const { id, full, busy, since } = habit;
    const was = (Array.isArray(habit.was) ? habit.was : []).map((old: unknown) => {
      if (!isObject(old) || !isDay(old.until) || !isMinutes(old.full) || !isMinutes(old.busy)) throw bad;
      return { until: old.until, full: old.full, busy: old.busy };
    });
    return {
      id, full, busy, since, name: words(habit.name, 80) || "Habit",
      icon: typeof habit.icon === "string" && /^[a-z]{1,20}$/.test(habit.icon) ? habit.icon : "star",
      hue: Number.isInteger(habit.hue) && (habit.hue as number) >= 0 ? (habit.hue as number) % HUES.length : 0,
      ...(isTime(habit.at) && { at: habit.at }), ...(isDay(habit.ended) && { ended: habit.ended }), ...(was.length && { was }),
    };
  });
  const goals = (raw.goals as unknown[]).map((goal): PlanGoal => {
    if (!isObject(goal) || !isId(goal.id) || !isNumber(goal.target) || !isDay(goal.since)) throw bad;
    const { id, kind, target, since } = goal;
    if (kind !== "number" && kind !== "hours" && kind !== "money" && kind !== "once") throw bad;
    const clients = Array.isArray(goal.clients) ? goal.clients.map((name) => words(name, 80)).filter(Boolean) : [];
    return {
      id, kind, target, since, name: words(goal.name, 80) || "Goal", value: isNumber(goal.value) ? goal.value : 0, start: isNumber(goal.start) ? goal.start : 0,
      ...(isDay(goal.until) && { until: goal.until }), ...(isId(goal.habit) && { habit: goal.habit }), ...(isId(goal.card) && { card: goal.card }), ...(clients.length && { clients }),
    };
  });
  const days = Object.fromEntries(Object.entries(raw.days as object).map(([day, value]: [string, unknown]): [string, PlanDay] => {
    if (!isDay(day) || !isObject(value)) throw bad;
    const done = Object.entries(isObject(value.done) ? value.done : {}).map(([id, minutes]) => {
      if (!isId(id) || !isMinutes(minutes)) throw bad;
      return [id, minutes] as const;
    });
    const notes = Object.entries(isObject(value.notes) ? value.notes : {}).flatMap(([id, note]) => (isId(id) && words(note, 300) ? [[id, words(note, 300)] as const] : []));
    return [day, {
      ...(typeof value.busy === "boolean" && { busy: value.busy }),
      ...(done.length && { done: Object.fromEntries(done) }), ...(notes.length && { notes: Object.fromEntries(notes) }),
    }];
  }));
  const light = Array.isArray(raw.light) ? raw.light.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6) : [];
  const quiet = PLAN_ALERTS.filter((alert) => Array.isArray(raw.quiet) && raw.quiet.includes(alert));
  return { habits, goals, days, ...(light.length && { light }), ...(isTime(raw.evening) && { evening: raw.evening }), ...(quiet.length && { quiet }) };
}

function parseLabels(raw: unknown): { labels?: Label[] } {
  const labels = (Array.isArray(raw) ? raw : []).flatMap((label: unknown): Label[] => {
    if (!isObject(label) || typeof label.text !== "string" || !label.text.trim()) return [];
    const color = NOTE_COLORS.find((name) => name === label.color) ?? "graphite";
    return [{ text: label.text.trim().slice(0, 30), color }];
  });
  return labels.length ? { labels: labels.slice(0, 20) } : {};
}

const isEmoji = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 40 && /^[\p{Emoji}\p{Emoji_Component}]+$/u.test(v) && !/^[\d#*]+$/.test(v);

function parseCrop(raw: unknown) {
  if (!isObject(raw)) return {};
  const { x, y, width, height } = raw;
  if (!isShare(x) || !isShare(y) || !isShare(width) || !isShare(height)) return {};
  if (width < 0.01 || height < 0.01 || x + width > 1.001 || y + height > 1.001) return {};
  return { crop: { x, y, width, height } };
}

const parseFilter = (raw: unknown) => {
  const filter = PHOTO_FILTERS.find((name) => name === raw);
  return filter ? { filter } : {};
};

/** Checks an item from outside the app. `kindOf` looks up the media it may refer to. */
export function parseElement(
  raw: unknown,
  kindOf: (assetId: string) => AssetKind | undefined,
  canvasId?: string,
): CanvasElement {
  const bad = new BackupError("This backup contains an invalid canvas item, so nothing was imported.");
  if (!isObject(raw)) throw bad;
  const { id, x, y, width, height, z } = raw;
  const canvas = canvasId ?? raw.canvasId;
  if (!isId(id) || !isId(canvas) || !isNumber(x) || !isNumber(y) || !isPositive(width) || !isPositive(height) || !isNumber(z)) {
    throw bad;
  }
  const color = isColor(raw.color) && { color: raw.color };
  const stroke = isPositive(raw.stroke) && { stroke: Math.min(raw.stroke, 10_000) };
  const fill = isShare(raw.fill) && { fill: raw.fill };
  const base = {
    id, canvasId: canvas, x, y, width, height, z,
    ...(raw.locked === true && { locked: true as const }),
    ...(isShare(raw.opacity) && raw.opacity < 1 && { opacity: raw.opacity }),
    ...(isId(raw.group) && { group: raw.group }),
    ...parseLabels(raw.labels),
  };
  if (raw.type === "note" && typeof raw.text === "string") {
    const links = (Array.isArray(raw.links) ? raw.links : []).flatMap((link: unknown): NoteLink[] =>
      isObject(link) && typeof link.name === "string" && isId(link.canvasId)
        ? [{ name: link.name.slice(0, 80), canvasId: link.canvasId, ...(isId(link.itemId) && { itemId: link.itemId }) }]
        : [],
    );
    return { ...base, type: "note", text: raw.text, ...(links.length && { links }), ...(isNumber(raw.size) && raw.size >= NOTE_SCALE.min && raw.size <= NOTE_SCALE.max && raw.size !== 1 && { size: raw.size }), ...color };
  }
  if (raw.type === "text" && typeof raw.text === "string" && isPositive(raw.fontSize)) {
    return { ...base, type: "text", text: raw.text, fontSize: raw.fontSize, autoWidth: raw.autoWidth === true, ...color };
  }
  if ((raw.type === "image" || raw.type === "video") && typeof raw.assetId === "string") {
    if (kindOf(raw.assetId) !== raw.type) {
      throw new BackupError("This backup is missing some of its media files, so nothing was imported.");
    }
    const animated = raw.animated === true ? { animated: true } : {};
    const edited = raw.type === "image" && !raw.animated && { ...parseCrop(raw.crop), ...parseFilter(raw.filter) };
    return { ...base, type: raw.type, assetId: raw.assetId, ...animated, ...edited };
  }
  if (raw.type === "audio" && typeof raw.assetId === "string") {
    if (kindOf(raw.assetId) !== "audio") {
      throw new BackupError("This backup is missing some of its media files, so nothing was imported.");
    }
    const name = typeof raw.name === "string" ? raw.name.slice(0, 255) : "Audio";
    const duration = isPositive(raw.duration) ? raw.duration : 0;
    return { ...base, type: "audio", assetId: raw.assetId, name, duration, ...color };
  }
  if (raw.type === "shape" && SHAPES.includes(raw.kind as never)) {
    return { ...base, type: "shape", kind: raw.kind as (typeof SHAPES)[number], ...color, ...stroke, ...fill };
  }
  if (raw.type === "arrow" && isPoint(raw.start) && isPoint(raw.end)) {
    const { start, end } = raw;
    return {
      ...base,
      type: "arrow",
      start: { x: start.x, y: start.y },
      end: { x: end.x, y: end.y },
      ...(isId(raw.startId) && { startId: raw.startId }),
      ...(isId(raw.endId) && { endId: raw.endId }),
      ...(isNumber(raw.bend) && raw.bend && { bend: Math.max(-3, Math.min(3, raw.bend)) }),
      ...(typeof raw.text === "string" && raw.text && { text: raw.text.replace(/\n/g, " ").slice(0, 200) }),
      head: raw.head === true,
      ...stroke,
      ...color,
    };
  }
  if (raw.type === "draw" && Array.isArray(raw.points) && isPositive(raw.stroke)) {
    const { points } = raw;
    if (points.length < 4 || points.length % 2 || !points.every(isNumber)) throw bad;
    return { ...base, type: "draw", points, stroke: raw.stroke, ...color };
  }
  if (raw.type === "todo" && Array.isArray(raw.items) && raw.items.length) {
    const items = raw.items.map((item: unknown) => {
      if (!isObject(item) || typeof item.text !== "string") throw bad;
      return { text: item.text.replace(/\n/g, " "), done: item.done === true, ...whenOf(item) };
    });
    return { ...base, type: "todo", items, ...color };
  }
  if (raw.type === "table" && Array.isArray(raw.cells) && raw.cells.length && Array.isArray(raw.cells[0])) {
    const columns = raw.cells[0].length;
    const cells = raw.cells.map((row: unknown) => {
      if (!Array.isArray(row) || !columns || row.length !== columns || !row.every((v) => typeof v === "string")) throw bad;
      return row as string[];
    });
    return { ...base, type: "table", cells, ...color };
  }
  if (raw.type === "board" && isId(raw.target)) return { ...base, type: "board", target: raw.target, ...color };
  if (raw.type === "frame" && typeof raw.title === "string") {
    return { ...base, type: "frame", title: raw.title.slice(0, 200), ...color, ...fill, ...(raw.stack === true && { stack: true as const }) };
  }
  if (raw.type === "emoji" && isEmoji(raw.emoji)) {
    return { ...base, type: "emoji", emoji: raw.emoji, name: typeof raw.name === "string" ? raw.name.slice(0, 100) : "" };
  }
  if (raw.type === "countdown" && typeof raw.title === "string" && isDay(raw.date)) {
    return { ...base, type: "countdown", title: raw.title.replace(/\n/g, " ").slice(0, 200), date: raw.date, ...color };
  }
  if (raw.type === "money" && typeof raw.title === "string" && Array.isArray(raw.entries)) {
    const currency = typeof raw.currency === "string" && /^[A-Z]{3}$/.test(raw.currency) ? raw.currency : "USD";
    const words = (v: unknown, length: number) => (typeof v === "string" ? v.replace(/\n/g, " ").slice(0, length) : "");
    const entries = raw.entries.map((entry: unknown): MoneyEntry => {
      if (!isObject(entry) || !isId(entry.id) || (entry.kind !== "in" && entry.kind !== "out") || !isDay(entry.day)) throw bad;
      if (!Number.isSafeInteger(entry.amount) || !isPositive(entry.amount) || entry.amount > MAX_AMOUNT) throw bad;
      const { id, kind, day, amount } = entry;
      return {
        id, kind, amount, category: words(entry.category, 40) || "Other", note: words(entry.note, 200), day,
        ...(words(entry.client, 80).trim() && { client: words(entry.client, 80).trim() }),
        ...(entry.unpaid === true && kind === "in" && entry.monthly !== true && { unpaid: true as const }),
        ...(isDay(entry.billed) && { billed: entry.billed }),
        ...(entry.monthly === true && { monthly: true as const }),
        ...(entry.monthly === true && typeof entry.until === "string" && isDay(`${entry.until}-01`) && { until: entry.until }),
      };
    });
    const clients = Array.isArray(raw.clients) ? [...new Set(raw.clients.map((name) => words(name, 80).trim()))].filter(Boolean) : [];
    return { ...base, type: "money", title: raw.title.replace(/\n/g, " ").slice(0, 200), currency, entries, ...(clients.length && { clients }), ...color };
  }
  if (raw.type === "plan" && typeof raw.title === "string" && Array.isArray(raw.habits) && Array.isArray(raw.goals) && isObject(raw.days)) {
    return { ...base, type: "plan", title: raw.title.replace(/\n/g, " ").slice(0, 200), ...parsePlan(raw, bad), ...color };
  }
  if (raw.type === "link" && typeof raw.url === "string" && typeof raw.title === "string") {
    const url = parseUrl(raw.url);
    if (!url) throw bad;
    const preview = parsePreview(raw.preview);
    const picture = preview && isId(raw.assetId) && kindOf(raw.assetId) === "image" && { assetId: raw.assetId };
    return { ...base, type: "link", url, title: raw.title.slice(0, 200), ...color, ...(preview && { preview }), ...picture,
      ...(typeof raw.caption === "string" && raw.caption && { caption: raw.caption.slice(0, 500) }),
      ...(raw.hidePicture === true && { hidePicture: true as const }),
      ...(raw.hideInfo === true && { hideInfo: true as const }),
    };
  }
  throw bad;
}

export function parsePreview(raw: unknown): LinkPreview | null {
  if (!isObject(raw)) return null;
  const text = (v: unknown, length: number) => (typeof v === "string" ? v.slice(0, length) : "");
  const icon = text(raw.icon, 20_000);
  return {
    title: text(raw.title, 200),
    description: text(raw.description, 400),
    ...(/^data:image\/png;base64,[\w+/=]+$/.test(icon) && { icon }),
    ...(isPositive(raw.ratio) && { ratio: raw.ratio }),
  };
}

export function parseSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS };
  if (!isObject(raw)) return s;
  if (typeof raw.workspaceName === "string") s.workspaceName = raw.workspaceName.slice(0, 60) || s.workspaceName;
  if (raw.wheelMode === "pan" || raw.wheelMode === "zoom") s.wheelMode = raw.wheelMode;
  const pick = <T extends string>(list: readonly T[], value: unknown, fallback: T) =>
    list.includes(value as T) ? (value as T) : fallback;
  s.font = pick(FONTS, raw.font, s.font);
  s.fontSize = pick(FONT_SIZES, raw.fontSize, s.fontSize);
  s.theme = pick(THEMES, raw.theme, s.theme);
  s.density = pick(DENSITIES, raw.density, s.density);
  if (/^(dark|light|#[0-9a-f]{6})$/i.test(String(raw.background))) s.background = String(raw.background);
  if (typeof raw.grid === "boolean") s.grid = raw.grid;
  if (typeof raw.linkPreviews === "boolean") s.linkPreviews = raw.linkPreviews;
  if (isId(raw.currentCanvasId)) s.currentCanvasId = raw.currentCanvasId;
  return s;
}

export const parseName = (v: unknown) => (typeof v === "string" && v.trim().slice(0, 60)) || DEFAULT_CANVAS_NAME;

export function parseViewport(v: unknown): Viewport {
  if (!isObject(v) || !isNumber(v.x) || !isNumber(v.y) || !isPositive(v.zoom)) return START_VIEW;
  return { x: v.x, y: v.y, zoom: v.zoom };
}

export function parseCanvases(raw: unknown): CanvasInfo[] {
  const list = Array.isArray(raw) ? raw : [];
  const canvases = list.flatMap((c): CanvasInfo[] =>
    isObject(c) && isId(c.id)
      ? [
          {
            id: c.id,
            name: parseName(c.name),
            createdAt: isNumber(c.createdAt) ? c.createdAt : 0,
            viewport: parseViewport(c.viewport),
          },
        ]
      : [],
  );
  const unique = new Set(canvases.map((c) => c.id)).size;
  if (!list.length || canvases.length !== list.length || unique !== list.length) {
    throw new BackupError("The backup is damaged: its list of canvases is invalid.");
  }
  return canvases;
}

/** Where a backup is read from: a ZIP file or a connected folder. */
export type BackupSource = {
  /** Null if there is no such file. */
  text(path: string): Promise<string | null>;
  blob(path: string): Promise<Blob | null>;
};

async function readJson(source: BackupSource, name: string): Promise<unknown> {
  const text = await source.text(name);
  if (text === null) throw new BackupError(`This isn’t a Kept backup: ${name} is missing.`);
  try {
    return JSON.parse(text);
  } catch {
    throw new BackupError(`The backup is damaged: ${name} can’t be read.`);
  }
}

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
  return parseBackup({
    text: async (path) => (await zip.file(path)?.async("string")) ?? null,
    async blob(path) {
      const bytes = await zip.file(path)?.async("arraybuffer");
      return bytes ? new Blob([bytes]) : null;
    },
  });
}

/** Reads and checks a whole backup. Nothing is written to the database here. */
export async function parseBackup(source: BackupSource): Promise<Backup> {
  const manifest = await readJson(source, "manifest.json");
  if (!isObject(manifest) || manifest.format !== FORMAT || !isNumber(manifest.schemaVersion)) {
    throw new BackupError("This isn’t a Kept backup.");
  }
  if (manifest.schemaVersion > SCHEMA_VERSION) {
    throw new BackupError("This backup was made with a newer version of Kept. Update the app, then try again.");
  }
  const rawElements = await readJson(source, "elements.json");
  const rawSettings = await readJson(source, "settings.json");
  // Version 1 had a single canvas, whose name and view were part of the settings.
  const single = manifest.schemaVersion < 2;
  const old = isObject(rawSettings) ? rawSettings : {};
  const canvases = single
    ? [{ id: FIRST_CANVAS_ID, name: parseName(old.canvasName), createdAt: 0, viewport: parseViewport(old.viewport) }]
    : parseCanvases(await readJson(source, "canvases.json"));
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
    const data = await source.blob(entry.path);
    if (!data) throw new BackupError(`The backup is incomplete: “${name}” is missing.`);
    const type = await sniff(data);
    // MP4 and WebM files can hold just sound.
    const onlySound = entry.kind === "audio" && type?.kind === "video";
    if (!type || (type.kind !== entry.kind && !onlySound) || data.size !== entry.size) {
      throw new BackupError(`The backup is damaged: “${name}” isn’t a valid media file.`);
    }
    const mime = onlySound ? type.mime.replace("video/", "audio/") : type.mime;
    assets.set(entry.id, {
      id: entry.id,
      kind: entry.kind as AssetKind,
      name,
      mime,
      size: data.size,
      width: entry.width,
      height: entry.height,
      blob: data.slice(0, data.size, mime),
    });
  }

  const kindOf = (id: string) => assets.get(id)?.kind;
  const elements = rawElements.map((raw) =>
    parseElement(raw, kindOf, single ? FIRST_CANVAS_ID : undefined),
  );
  const canvasIds = new Set(canvases.map((c) => c.id));
  if (elements.some((el) => !canvasIds.has(el.canvasId))) {
    throw new BackupError("The backup is damaged: an item belongs to an unknown canvas.");
  }
  if (new Set(elements.map((el) => el.id)).size !== elements.length) {
    throw new BackupError("The backup is damaged: it lists the same item twice.");
  }
  return {
    createdAt: typeof manifest.createdAt === "string" ? manifest.createdAt : "",
    canvases,
    elements,
    settings: parseSettings(rawSettings),
    assets: [...assets.values()],
  };
}

export type RestoreMode = "merge" | "replace";

/**
 * Writes a checked backup in a single transaction, so it lands completely or not at all.
 * - merge: adds missing canvases and items. Whatever exists already is never touched.
 * - replace: the workspace becomes the backup. Replaced media stays until the next launch for undo.
 */
export async function restoreBackup(
  db: WorkspaceDB,
  backup: Backup,
  mode: RestoreMode,
): Promise<{ added: CanvasElement[]; skipped: number }> {
  return db.transaction("rw", db.elements, db.assets, db.canvases, db.settings, async () => {
    let incoming = backup.elements;
    if (mode === "merge") {
      const current = await db.elements.toArray();
      const ids = new Set(current.map((el) => el.id));
      const top = current.reduce((max, el) => Math.max(max, el.z), 0);
      incoming = incoming.filter((el) => !ids.has(el.id)).map((el) => ({ ...el, z: el.z + top }));
      const known = new Set(await db.canvases.toCollection().primaryKeys());
      await db.canvases.bulkPut(backup.canvases.filter((c) => !known.has(c.id)));
    } else {
      await db.elements.clear();
      await db.canvases.clear();
      await db.canvases.bulkPut(backup.canvases);
      const rows = Object.entries(backup.settings).map(([key, value]) => ({ key, value }));
      await db.settings.bulkPut(rows);
    }

    const needed = new Set(incoming.filter(hasAsset).map((el) => el.assetId));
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
    const added = incoming.map((el) =>
      hasAsset(el) && renamed.has(el.assetId) ? { ...el, assetId: renamed.get(el.assetId)! } : el,
    );
    await db.elements.bulkPut(added);
    return { added, skipped: backup.elements.length - added.length };
  });
}

export function backupFileName(workspaceName: string, date = new Date()) {
  const slug = workspaceName.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  const day = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  return `${slug || "workspace"}-${day}.zip`;
}
