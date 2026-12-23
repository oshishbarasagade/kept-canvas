import { clock, describeDue, today } from "./dates";
import { tick, type When, whenOf } from "./todo";
import { parseElement } from "./backup";
import { db } from "./db";
import { withEnds } from "./connect";
import { boundsOf } from "./geometry";
import { withContents } from "./frames";
import { dueWidth, fit, fitNote, LINK, NOTE } from "./measure";
import { moveElement } from "./resize";
import { loadPreview } from "./preview";
import { commit, getState, recordHistory, select, toolColor, topZ, updateLive, toast, undo } from "./store";
import { type CanvasElement, type Changes, type Label, type LinkElement, type NoteLink, type Point } from "./types";
import { parseUrl } from "./url";

const byLayer = (a: CanvasElement, b: CanvasElement) => a.z - b.z;

export const selectedElements = () => {
  const { selection, elements } = getState();
  return selection.flatMap((id) => elements[id] ?? []).sort(byLayer);
};

/** The selection, where frames bring what is in them. */
export const selectedWithContents = () =>
  withContents(selectedElements(), Object.values(getState().elements)).sort(byLayer);

const toChanges = (els: CanvasElement[]): Changes => Object.fromEntries(els.map((el) => [el.id, el]));

const unlocked = (els: CanvasElement[]) => els.filter((el) => !el.locked);

/** Locks the selection, or unlocks it if all of it is locked. Frames take along what is in them. */
export function toggleLock() {
  const selected = selectedElements();
  if (!selected.length) return;
  const lock = !selected.every((el) => el.locked);
  commit(
    toChanges(
      selectedWithContents()
        .filter((el) => !!el.locked !== lock)
        .map(({ locked: _, ...el }) => (lock ? { ...el, locked: true } : el) as CanvasElement),
    ),
  );
}

export function unlockAll() {
  const els = Object.values(getState().elements).filter((el) => el.locked);
  commit(toChanges(els.map(({ locked: _, ...el }) => el as CanvasElement)));
  select(els.map((el) => el.id));
}

/** What can be changed right now, for "select all". */
export const selectAll = () => select(unlocked(Object.values(getState().elements)).map((el) => el.id));

/** Adds copies of `els` on top of everything, moved by `offset`, and selects them. */
function addCopies(els: CanvasElement[], offset: Point) {
  const { canvasId } = getState();
  const base = topZ();
  const ids = new Map(els.map((el) => [el.id, crypto.randomUUID() as string]));
  const groups = new Map(els.flatMap((el) => (el.group ? [[el.group, crypto.randomUUID() as string]] : [])));
  const copies = [...els].sort(byLayer).map(({ locked: _, ...rest }, i) => {
    // A copy is there to be moved, so it is never locked.
    const el = rest as CanvasElement;
    const copy = { ...moveElement(el, offset.x, offset.y), id: ids.get(el.id)!, canvasId, z: base + i + 1,
      // Copies are a group of their own.
      ...(el.group && { group: groups.get(el.group)! }),
    };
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
  const els = unlocked(selectedElements());
  const moving = new Set(els.map((el) => el.id));
  const rest = Object.values(getState().elements).filter((el) => !moving.has(el.id));
  if (!els.length || !rest.length) return;
  const start =
    where === "front"
      ? Math.max(...rest.map((el) => el.z)) + 1
      : Math.min(...rest.map((el) => el.z)) - els.length;
  commit(toChanges(els.map((el, i) => ({ ...el, z: start + i }))));
}

/** The items before a slider or colour field is let go. */
let styling: Changes | null = null;

/** Changes the look of the selection at once. `endStyle` makes all of it one undo step. */
export function styleSelection(change: (el: CanvasElement) => CanvasElement) {
  const els = unlocked(selectedElements());
  styling ??= toChanges(els);
  updateLive(toChanges(els.map((el) => fit(change(el)))));
}

export function endStyle() {
  if (styling) recordHistory(styling);
  styling = null;
}

let lastPaste = { x: NaN, y: NaN, count: 0 };

/** Centres pasted items on `at`. Repeated pastes in one place are fanned out. */
export async function pasteElements(json: string, at: Point) {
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

export function addLink(url: string, title: string, at: Point) {
  const { width, height } = LINK;
  const id = crypto.randomUUID();
  const { canvasId } = getState();
  const box = { x: at.x - width / 2, y: at.y - height / 2, width, height };
  const link: LinkElement = { id, canvasId, type: "link", ...box, z: topZ() + 1, url, title, ...toolColor("link") };
  commit({ [id]: fit(link) }, { immediate: true });
  select([id]);
  if (getState().settings.linkPreviews) void loadPreview(id);
}

export function changeLink(id: string, url: string, title: string, caption: string) {
  const el = getState().elements[id];
  if (el?.type !== "link") return;
  if (url === el.url) return commit({ [id]: fit({ ...el, title, caption }) });
  const { preview: _, assetId: __, ...plain } = el;
  commit({ [id]: fit({ ...plain, url, title, caption }) });
  if (getState().settings.linkPreviews) void loadPreview(id);
}

/** Bends a straight arrow, or makes a bent one straight. */
export function toggleBend(id: string) {
  const el = getState().elements[id];
  if (el?.type !== "arrow" || el.locked) return;
  const { bend, ...straight } = el;
  const next = bend ? straight : { ...el, bend: 0.25 };
  commit({ [id]: withEnds(next, next.start, next.end) });
}

/** Adds a label to the selected items, or takes it away if all have it. */
export function toggleLabel(label: Label) {
  const els = unlocked(selectedElements());
  const has = (el: CanvasElement) => !!el.labels?.some((l) => l.text === label.text);
  const remove = els.every(has);
  commit(
    toChanges(
      els.map((el) => {
        const { labels = [], ...rest } = el;
        const others = labels.filter((l) => l.text !== label.text);
        const next = remove ? others : [...others, label];
        return (next.length ? { ...rest, labels: next } : rest) as CanvasElement;
      }),
    ),
  );
}

/** Ticks a task on the open canvas. */
export function tickTask(id: string, index: number) {
  const el = getState().elements[id];
  if (el?.type !== "todo" || el.locked) return;
  const now = today();
  const items = el.items.map((item, i) => (i === index ? tick(item, now) : item));
  commit({ [id]: { ...el, items } });
  const { done, due, time } = items[index]!;
  if (done || el.items[index]!.done) return;
  toast(`Done. Next: ${describeDue(due!, time, now, clock()).text}`, { label: "Undo", run: undo }, { untilChange: true, duration: 6000 });
}

/** Sets when a task is due. Nothing means never. */
export function setDue(id: string, index: number, when: When) {
  const el = getState().elements[id];
  if (el?.type !== "todo" || el.locked) return;
  const items = el.items.map((item, i) =>
    i === index ? { text: item.text, done: item.done, ...whenOf(when) } : item,
  );
  // Times need room next to the tasks.
  const width = dueWidth({ items }) > dueWidth(el) && when.time ? Math.max(el.width, 340) : el.width;
  commit({ [id]: fit({ ...el, items, width }) });
}

/** Writes [[Name]] into a note, which then leads to `target`. */
export function linkNote({ id, start, end }: { id: string; start: number; end: number }, wanted: string, target: Omit<NoteLink, "name">) {
  const el = getState().elements[id];
  if (el?.type !== "note") return;
  const base = wanted.replace(/[[\]\s]+/g, " ").trim().slice(0, 40).trim() || "Item";
  const links = (el.links ?? []).filter((link) => el.text.includes(`[[${link.name}]]`));
  const same = links.find((link) => link.canvasId === target.canvasId && link.itemId === target.itemId);
  let name = same?.name ?? base;
  for (let n = 2; !same && links.some((link) => link.name === name); n++) name = `${base} ${n}`;
  const text = `${el.text.slice(0, start)}[[${name}]]${el.text.slice(end)}`;
  commit({ [id]: fit({ ...el, text, links: same ? links : [...links, { name, ...target }] }) });
}

/** Shows or hides the picture of a link, or its text. One of both always stays. */
export function toggleLinkPart(id: string, part: "hidePicture" | "hideInfo") {
  const el = getState().elements[id];
  if (el?.type !== "link" || el.locked) return;
  if (part === "hidePicture" && !el.assetId) return void loadPreview(id, true);
  const other = part === "hidePicture" ? "hideInfo" : "hidePicture";
  const { [part]: hidden, [other]: otherHidden, ...rest } = el;
  const next = hidden ? { ...rest, ...(otherHidden && { [other]: true as const }) } : { ...rest, [part]: true as const };
  commit({ [id]: fit(next as LinkElement) });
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

