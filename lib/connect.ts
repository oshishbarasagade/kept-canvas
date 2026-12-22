import { boundsOf, centerOf, contains } from "./geometry";
import type { ArrowElement, CanvasElement, Changes, Point, Rect } from "./types";

/** Space between the tip of an arrow and the item it points at. */
const GAP = 6;

/** Items an arrow can stick to. */
export const canConnect = (el: CanvasElement) =>
  el.type !== "arrow" && el.type !== "draw" && el.type !== "frame";

/** Where the line from the middle of `box` towards `to` leaves the box. */
function leave(box: Rect, to: Point): Point {
  const c = centerOf(box);
  const dx = to.x - c.x;
  const dy = to.y - c.y;
  if (!dx && !dy) return c;
  const scale = Math.min(
    (box.width / 2 + GAP) / Math.abs(dx || 1e-9),
    (box.height / 2 + GAP) / Math.abs(dy || 1e-9),
  );
  // If the other end is inside the box, there is nothing to shorten.
  return scale >= 1 ? c : { x: c.x + dx * scale, y: c.y + dy * scale };
}

/** The point that pulls a bent arrow to the side. Of straight ones, null. */
export function controlOf({ start, end, bend }: Pick<ArrowElement, "start" | "end" | "bend">): Point | null {
  if (!bend) return null;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  // The curve only goes half the way to its control point.
  return { x: (start.x + end.x) / 2 - dy * bend * 2, y: (start.y + end.y) / 2 + dx * bend * 2 };
}

/** Where the arrow is after a part of its way, from 0 to 1. */
export function pointAt(arrow: Pick<ArrowElement, "start" | "end" | "bend">, t: number): Point {
  const { start, end } = arrow;
  const c = controlOf(arrow) ?? { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const mix = (a: number, b: number, d: number) => a * (1 - t) ** 2 + 2 * b * t * (1 - t) + d * t ** 2;
  return { x: mix(start.x, c.x, end.x), y: mix(start.y, c.y, end.y) };
}

/** The arrow as short straight pieces. */
export const pathOf = (arrow: Pick<ArrowElement, "start" | "end" | "bend">): Point[] =>
  arrow.bend ? Array.from({ length: 25 }, (_, i) => pointAt(arrow, i / 24)) : [arrow.start, arrow.end];

/** The bend that brings the middle of the arrow as close to `p` as possible. */
export function bendTo({ start, end }: Pick<ArrowElement, "start" | "end">, p: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = dx * dx + dy * dy || 1;
  const off = ((p.y - (start.y + end.y) / 2) * dx - (p.x - (start.x + end.x) / 2) * dy) / length;
  return Math.max(-3, Math.min(3, off));
}

/** The box of an arrow follows from its ends and its bend. */
export function withEnds(arrow: ArrowElement, start: Point, end: Point): ArrowElement {
  const box = boundsOf(pathOf({ start, end, bend: arrow.bend }).map((p) => ({ ...p, width: 0, height: 0 })))!;
  return { ...arrow, start, end, ...box, width: Math.max(box.width, 1), height: Math.max(box.height, 1) };
}

type Lookup = (id: string) => CanvasElement | null | undefined;

/** Brings the ends to the edges of the items they stick to. Ends of deleted items come loose. */
export function attach(arrow: ArrowElement, find: Lookup): ArrowElement {
  const from = arrow.startId ? find(arrow.startId) : null;
  const to = arrow.endId ? find(arrow.endId) : null;
  const { startId, endId, ...loose } = arrow;
  const next: ArrowElement = { ...loose, ...(from && { startId }), ...(to && { endId }) };
  const start = from ? centerOf(from) : arrow.start;
  const end = to ? centerOf(to) : arrow.end;
  const side = controlOf({ start, end, bend: arrow.bend });
  return withEnds(next, from ? leave(from, side ?? end) : start, to ? leave(to, side ?? start) : end);
}

/** Adds the arrows that have to follow when `changes` are applied to `elements`. */
export function followChanges(elements: Record<string, CanvasElement>, changes: Changes): Changes {
  const find: Lookup = (id) => (id in changes ? changes[id] : elements[id]);
  const result = { ...changes };
  const arrows = new Map<string, ArrowElement>();
  for (const el of Object.values(elements)) {
    if (el.type !== "arrow" || el.id in changes) continue;
    if ((el.startId && el.startId in changes) || (el.endId && el.endId in changes)) arrows.set(el.id, el);
  }
  for (const el of Object.values(changes)) {
    if (el?.type === "arrow" && (el.startId || el.endId)) arrows.set(el.id, el);
  }
  for (const arrow of arrows.values()) result[arrow.id] = attach(arrow, find);
  return result;
}

/** Topmost item under `p` that an arrow can stick to. */
export function connectTarget(elements: Iterable<CanvasElement>, p: Point): CanvasElement | null {
  let hit: CanvasElement | null = null;
  for (const el of elements) if (canConnect(el) && contains(el, p) && (!hit || el.z >= hit.z)) hit = el;
  return hit;
}
