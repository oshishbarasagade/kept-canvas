import { centerOf, contains } from "./geometry";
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

/** The box of an arrow follows from its ends. */
export function withEnds(arrow: ArrowElement, start: Point, end: Point): ArrowElement {
  return {
    ...arrow,
    start,
    end,
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.max(Math.abs(end.x - start.x), 1),
    height: Math.max(Math.abs(end.y - start.y), 1),
  };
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
  return withEnds(next, from ? leave(from, end) : start, to ? leave(to, start) : end);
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
