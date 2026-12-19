import { parseElement } from "./backup";
import { db } from "./db";
import { boundsOf } from "./geometry";
import { fitNote, NOTE } from "./measure";
import { commit, getState, select, topZ } from "./store";
import { type CanvasElement, type Changes, type NoteColor, type Point } from "./types";

const byLayer = (a: CanvasElement, b: CanvasElement) => a.z - b.z;

export const selectedElements = () => {
  const { selection, elements } = getState();
  return selection.flatMap((id) => elements[id] ?? []).sort(byLayer);
};

const toChanges = (els: CanvasElement[]): Changes => Object.fromEntries(els.map((el) => [el.id, el]));

/** Adds copies of `els` on top of everything, moved by `offset`, and selects them. */
function addCopies(els: CanvasElement[], offset: Point) {
  const { canvasId } = getState();
  const base = topZ();
  const copies = [...els].sort(byLayer).map((el, i) => ({
    ...el,
    id: crypto.randomUUID(),
    canvasId,
    x: el.x + offset.x,
    y: el.y + offset.y,
    z: base + i + 1,
  }));
  commit(toChanges(copies), { immediate: true });
  select(copies.map((el) => el.id));
}

export function duplicateSelection() {
  const els = selectedElements();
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

export function colorNotes(color: NoteColor) {
  const notes = selectedElements().filter((el) => el.type === "note");
  commit(toChanges(notes.map((el) => ({ ...el, color }))));
}

const CLIPBOARD_TYPE = "application/x-kept+json";

/** Puts the selection on the system clipboard, also as plain text for other apps. */
export function copySelection(data: DataTransfer): boolean {
  const els = selectedElements();
  if (!els.length) return false;
  data.setData(CLIPBOARD_TYPE, JSON.stringify(els));
  const text = els.flatMap((el) => ("text" in el && el.text ? [el.text] : [])).join("\n\n");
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

/** Plain text from other apps becomes a note. */
export function pasteText(text: string, at: Point) {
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

