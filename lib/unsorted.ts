import { boundsOf, centerOf, toWorld } from "./geometry";
import { fit, LINK, NOTE } from "./measure";
import { moveElement } from "./resize";
import { loadPreview } from "./preview";
import { commit, getState, screenCenter, select, setTool, toast, topZ, toUnsorted, updateUnsorted, useStore } from "./store";
import { type CanvasElement, canKeep, type Changes, type LinkElement, type Point, UNSORTED_ID } from "./types";
import { parseUrl } from "./url";
import { saver } from "./workspace";

const toChanges = (els: CanvasElement[]): Changes => Object.fromEntries(els.map((el) => [el.id, el]));

const wantsPreview = (el: CanvasElement) =>
  el.type === "link" && !el.preview && getState().settings.linkPreviews && void loadPreview(el.id);

/** Moves items from the canvas to the panel, as one undo step. Locked ones stay. */
export function keepForLater(els: CanvasElement[]) {
  const moving = els.filter((el) => canKeep(el) && !el.locked).sort((a, b) => a.z - b.z);
  if (!moving.length) return;
  const kept = toUnsorted(moving);
  commit(Object.fromEntries(moving.map((el) => [el.id, null])), { immediate: true, unsorted: toChanges(kept) });
  useStore.setState({ unsortedOpen: true });
  kept.forEach(wantsPreview);
}

/** Adds a note, or a link if the text is an address. */
export function addUnsortedText(text: string) {
  const url = /^(https?:\/\/|www\.)\S+$/i.test(text.trim()) && parseUrl(text);
  const place = { id: "", canvasId: UNSORTED_ID, x: 0, y: 0, z: 0 };
  const el: CanvasElement = url
    ? ({ ...place, type: "link", width: LINK.width, height: LINK.height, url, title: "" } satisfies LinkElement)
    : { ...place, type: "note", width: text.length > 400 ? 360 : NOTE.width, height: 1, text: text.trim() };
  const added = toUnsorted([fit(el)]);
  updateUnsorted(toChanges(added));
  void saver.flush();
  added.forEach(wantsPreview);
}

/** Moves an item from the panel to the canvas, around a screen position. */
export function placeUnsorted(id: string, at?: Point) {
  const { unsorted, canvasId, viewport, elements } = getState();
  const waiting = unsorted[id];
  if (!waiting) return;
  const el = fit(waiting);
  const middle = centerOf(boundsOf([el])!);
  const target = toWorld(at ?? screenCenter(), viewport);
  // Several items sent to the middle must not hide each other.
  const taken = Object.values(elements).map(centerOf);
  while (!at && taken.some((c) => Math.hypot(c.x - target.x, c.y - target.y) < 12)) {
    target.x += 24;
    target.y += 24;
  }
  const placed = {
    ...moveElement(el, target.x - middle.x, target.y - middle.y),
    id: crypto.randomUUID() as string,
    canvasId,
    z: topZ() + 1,
  };
  commit({ [placed.id]: placed }, { immediate: true, unsorted: { [id]: null } });
  setTool("select");
  select([placed.id]);
  wantsPreview(placed);
}

export function deleteUnsorted(id: string) {
  const el = getState().unsorted[id];
  if (!el) return;
  saver.queueTrash([el]);
  updateUnsorted({ [id]: null });
  void saver.flush();
  toast("Moved to the trash", { label: "Undo", run: () => updateUnsorted({ [id]: el }) });
}

/** Whether a screen position is on the open panel. */
export function isOverPanel(p: Point) {
  const box = document.querySelector("[data-unsorted]")?.getBoundingClientRect();
  return !!box && p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;
}
