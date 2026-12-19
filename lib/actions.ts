import { parseElement } from "./backup";
import { db } from "./db";
import { boundsOf } from "./geometry";
import { withContents } from "./frames";
import { fitNote, NOTE } from "./measure";
import { moveElement } from "./resize";
import { commit, getState, select, topZ } from "./store";
import { type CanvasElement, type Changes, isColored, type NoteColor, type Point, textOf } from "./types";
import { parseUrl } from "./url";

const byLayer = (a: CanvasElement, b: CanvasElement) => a.z - b.z;

export const selectedElements = () => {
  const { selection, elements } = getState();
  return selection.flatMap((id) => elements[id] ?? []).sort(byLayer);
};

/** The selection, where frames bring what is in them. */
const selectedWithContents = () =>
  withContents(selectedElements(), Object.values(getState().elements)).sort(byLayer);

const toChanges = (els: CanvasElement[]): Changes => Object.fromEntries(els.map((el) => [el.id, el]));

/** Adds copies of `els` on top of everything, moved by `offset`, and selects them. */
function addCopies(els: CanvasElement[], offset: Point) {
  const { canvasId } = getState();
  const base = topZ();
  const ids = new Map(els.map((el) => [el.id, crypto.randomUUID() as string]));
  const copies = [...els].sort(byLayer).map((el, i) => {
    const copy = { ...moveElement(el, offset.x, offset.y), id: ids.get(el.id)!, canvasId, z: base + i + 1 };
    if (copy.type !== "arrow") return copy;
    // Copied arrows hold on to the copies, not to the originals.
    const { startId, endId, ...loose } = copy;
    const from = startId && ids.get(startId);
    const to = endId && ids.get(endId);
    return { ...loose, ...(from && { startId: from }), ...(to && { endId: to }) };
  });
  commit(toChanges(copies), { immediate: true });
  select(copies.map((el) => el.id));
}

export function duplicateSelection() {
  const els = selectedWithContents();
  if (els.length) addCopies(els, { x: 24, y: 24 });
}

export function moveToLayer(where: "front" | "back") {
  const els = selectedElements();
  const moving = new Set(els.map((el) => el.id));
  const rest = Object.values(getState().elements).filter((el) => !moving.has(el.id));
  if (!els.length || !rest.length) return;
  const start =
    where === "front"
      ? Math.max(...rest.map((el) => el.z)) + 1
      : Math.min(...rest.map((el) => el.z)) - els.length;
  commit(toChanges(els.map((el, i) => ({ ...el, z: start + i }))));
}

export function colorSelection(color: NoteColor) {
  commit(toChanges(selectedElements().filter(isColored).map((el) => ({ ...el, color }))));
}

const CLIPBOARD_TYPE = "application/x-kept+json";

/** Puts the selection on the system clipboard, also as plain text for other apps. */
export function copySelection(data: DataTransfer): boolean {
  const els = selectedWithContents();
  if (!els.length) return false;
  data.setData(CLIPBOARD_TYPE, JSON.stringify(els));
  const text = els.map(textOf).filter(Boolean).join("\n\n");
  if (text) data.setData("text/plain", text);
  return true;
}

export const hasCopiedElements = (data: DataTransfer) => data.types.includes(CLIPBOARD_TYPE);

let lastPaste = { x: NaN, y: NaN, count: 0 };

/** Centres pasted items on `at`. Repeated pastes in one place are fanned out. */
export async function pasteElements(data: DataTransfer, at: Point) {
  // Read first: the clipboard is only accessible during the event itself.
  const json = data.getData(CLIPBOARD_TYPE);
  const { canvasId } = getState();
  let els: CanvasElement[];
  try {
    const raw = JSON.parse(json) as unknown[];
    const ids = raw.map((el) => (el as { assetId?: unknown }).assetId).filter((id) => typeof id === "string");
    const kinds = new Map(
      (await db.assets.bulkGet(ids)).flatMap((a) => (a ? [[a.id, a.kind] as const] : [])),
    );
    els = raw.map((el) => parseElement(el, (id) => kinds.get(id), canvasId));
  } catch {
    return; // Not something this workspace can use.
  }
  const bounds = boundsOf(els);
  if (!bounds || getState().canvasId !== canvasId) return;
  const again = lastPaste.x === at.x && lastPaste.y === at.y;
  lastPaste = { ...at, count: again ? lastPaste.count + 1 : 0 };
  const fan = lastPaste.count * 24;
  addCopies(els, {
    x: at.x - bounds.x - bounds.width / 2 + fan,
    y: at.y - bounds.y - bounds.height / 2 + fan,
  });
}

export const LINK = { width: 280, height: 64 };

export function addLink(url: string, title: string, at: Point) {
  const { width, height } = LINK;
  const id = crypto.randomUUID();
  const { canvasId } = getState();
  const box = { x: at.x - width / 2, y: at.y - height / 2, width, height };
  commit({ [id]: { id, canvasId, type: "link", ...box, z: topZ() + 1, url, title } }, { immediate: true });
  select([id]);
}

export function changeLink(id: string, url: string, title: string) {
  const el = getState().elements[id];
  if (el?.type === "link") commit({ [id]: { ...el, url, title } });
}

/** Without access to the opened page and without telling it where the visitor came from. */
export const openLink = (url: string) => window.open(url, "_blank", "noopener,noreferrer");

/** Text from other apps becomes a note, a web address becomes a link. */
export function pasteText(text: string, at: Point) {
  const url = /^(https?:\/\/|www\.)/i.test(text.trim()) && parseUrl(text);
  if (url) return addLink(url, "", at);
  const note = fitNote({
    id: crypto.randomUUID(),
    canvasId: getState().canvasId,
    type: "note",
    ...at,
    width: text.length > 400 ? 360 : NOTE.width,
    height: 0,
    z: topZ() + 1,
    text: text.replace(/\r\n?/g, "\n").trim(),
  });
  const el = { ...note, x: at.x - note.width / 2, y: at.y - note.height / 2 };
  commit({ [el.id]: el }, { immediate: true });
  select([el.id]);
}

