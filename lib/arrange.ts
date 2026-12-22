import { selectedElements } from "./actions";
import { withContents } from "./frames";
import { boundsOf } from "./geometry";
import { fit, LABEL } from "./measure";
import { moveElement } from "./resize";
import { commit, getState, select } from "./store";
import { type CanvasElement, type Changes, isMedia, type MediaElement, type Rect } from "./types";

export type Alignment = "left" | "center" | "right" | "top" | "middle" | "bottom";

const GAP = 24;

/** What moves as one: an item, a frame with its contents, or a group. */
type Unit = { box: Rect; els: CanvasElement[] };

export function unitsOf(selected: CanvasElement[]): Unit[] {
  const all = Object.values(getState().elements);
  // Arrows that hold on to something follow it by themselves.
  const free = selected.filter((el) => !el.locked && !(el.type === "arrow" && (el.startId || el.endId)));
  const inside = new Set(
    free.flatMap((el) => (el.type === "frame" ? withContents([el], all).filter((e) => e !== el).map((e) => e.id) : [])),
  );
  const outer = free.filter((el) => !inside.has(el.id));
  // The members of a group that is selected alone are arranged among themselves.
  const alone = new Set(outer.map((el) => el.group)).size === 1;
  const parts = new Map<string, CanvasElement[]>();
  for (const el of outer) {
    const key = (!alone && el.group) || el.id;
    parts.set(key, [...(parts.get(key) ?? []), el]);
  }
  return [...parts.values()].map((els) => ({
    box: boundsOf(els)!,
    els: withContents(els, all).filter((el) => !el.locked),
  }));
}

function place(units: Unit[], to: (unit: Unit, index: number) => { x?: number; y?: number }) {
  const changes: Changes = {};
  units.forEach((unit, i) => {
    const { x = unit.box.x, y = unit.box.y } = to(unit, i);
    for (const el of unit.els) changes[el.id] = moveElement(el, x - unit.box.x, y - unit.box.y);
  });
  commit(changes);
}

/** Brings the selected items in line with the edge or the middle of the selection. */
export function align(how: Alignment) {
  const units = unitsOf(selectedElements());
  const all = boundsOf(units.map((u) => u.box));
  if (!all) return;
  place(units, ({ box }) => {
    if (how === "left") return { x: all.x };
    if (how === "right") return { x: all.x + all.width - box.width };
    if (how === "center") return { x: all.x + (all.width - box.width) / 2 };
    if (how === "top") return { y: all.y };
    if (how === "bottom") return { y: all.y + all.height - box.height };
    return { y: all.y + (all.height - box.height) / 2 };
  });
}

/** Makes the spaces between the selected items the same. The outer ones stay. */
export function distribute(axis: "x" | "y") {
  const size = axis === "x" ? "width" : "height";
  const units = unitsOf(selectedElements()).sort((a, b) => a.box[axis] - b.box[axis]);
  if (units.length < 3) return;
  const start = units[0]!.box[axis];
  const end = Math.max(...units.map((u) => u.box[axis] + u.box[size]));
  const gap = (end - start - units.reduce((sum, u) => sum + u.box[size], 0)) / (units.length - 1);
  let at = start;
  place(units, (unit) => {
    const here = at;
    at += unit.box[size] + gap;
    return { [axis]: here };
  });
}

/** Rows from top to bottom, each from left to right. */
function inOrder(units: Unit[]) {
  const rest = [...units].sort((a, b) => a.box.y - b.box.y);
  const result: Unit[] = [];
  while (rest.length) {
    const line = rest[0]!.box.y + rest[0]!.box.height / 2;
    const end = rest.findIndex((u) => u.box.y > line);
    result.push(...rest.splice(0, end < 0 ? rest.length : end).sort((a, b) => a.box.x - b.box.x));
  }
  return result;
}

/** Puts the selected items into neat columns. Pictures and videos get the same width. */
export function tidyUp() {
  const units = inOrder(unitsOf(selectedElements()));
  if (units.length < 2) return;
  const isPicture = (u: Unit) => u.els.length === 1 && isMedia(u.els[0]!);
  const widths = units.filter(isPicture).map((u) => u.box.width).sort((a, b) => a - b);
  const common = widths[Math.floor(widths.length / 2)];
  const sized = units.map((unit): Unit => {
    if (!common || !isPicture(unit)) return unit;
    const el = unit.els[0] as MediaElement;
    const scaled = { ...el, width: common, height: (el.height * common) / el.width };
    return { box: scaled, els: [scaled] };
  });
  // Labels hang below their item and need room as well.
  const bottomOf = ({ box, els }: Unit) =>
    Math.max(...els.map((el) => (el.labels ? el.y + el.height + LABEL.top + LABEL.height : -Infinity)), box.y + box.height);
  const start = boundsOf(units.map((u) => u.box))!;
  const column = Math.max(...sized.map((u) => u.box.width)) + GAP;
  const heights = Array<number>(Math.ceil(Math.sqrt(sized.length))).fill(0);
  place(sized, (unit) => {
    const i = heights.indexOf(Math.min(...heights));
    const at = { x: start.x + i * column, y: start.y + heights[i]! };
    heights[i]! += bottomOf(unit) - unit.box.y + GAP;
    return at;
  });
}

const freeMedia = () => Object.values(getState().elements).filter((el) => isMedia(el) && !el.locked);
export const canTidyPhotos = () => freeMedia().length > 1;

export function tidyPhotos() {
  select(freeMedia().map((el) => el.id));
  tidyUp();
}

const setGroup = (els: CanvasElement[], group?: string) =>
  commit(
    Object.fromEntries(
      els.map(({ group: _, ...el }) => [el.id, fit((group ? { ...el, group } : el) as CanvasElement)]),
    ),
  );

const free = () => selectedElements().filter((el) => !el.locked);

/** Ties the selected items together. */
export function group() {
  if (free().length > 1) setGroup(free(), crypto.randomUUID());
}
export const ungroup = () => setGroup(free().filter((el) => el.group));

/** Whether the selection is one whole group. */
export const isGroup = (els: CanvasElement[]) =>
  els.length > 1 && !!els[0]!.group && els.every((el) => el.group === els[0]!.group);
