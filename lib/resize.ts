import { withEnds } from "./connect";
import { boundsOf, type Handle, MIN_SIZE, resizeRect } from "./geometry";
import { type CanvasElement, NOTE_SCALE, type NoteElement } from "./types";

const MIN_FONT = 8;

type Way = "free" | "ratio" | "width";

/** How a single item can be resized. Cards only get wider, pictures keep their shape. */
export function resizeWay(el: CanvasElement): Way {
  if (el.type === "note" || el.type === "shape" || el.type === "frame") return "free";
  return ["audio", "link", "todo", "table", "board"].includes(el.type) ? "width" : "ratio";
}

/** Cards need room for their controls. */
const minWidth = (el: CanvasElement) => (resizeWay(el) === "width" ? 180 : MIN_SIZE);

const smallestScale = (el: CanvasElement) =>
  el.type === "text" ? MIN_FONT / el.fontSize : MIN_SIZE / Math.max(Math.min(el.width, el.height), MIN_SIZE);

/** Gives the text of a note another size, compared with the usual one. */
export function withTextSize(el: NoteElement, size: number): NoteElement {
  const { size: _, ...plain } = el;
  const next = Math.round(Math.min(NOTE_SCALE.max, Math.max(NOTE_SCALE.min, size)) * 1000) / 1000;
  return next === 1 ? plain : { ...plain, size: next };
}

/** Moves an item. Arrows carry both of their ends along. */
export function moveElement<T extends CanvasElement>(el: T, dx: number, dy: number): T {
  const moved = { ...el, x: el.x + dx, y: el.y + dy };
  if (el.type !== "arrow") return moved;
  const shift = (p: { x: number; y: number }) => ({ x: p.x + dx, y: p.y + dy });
  return { ...moved, start: shift(el.start), end: shift(el.end) };
}

/**
 * Resizes `starts` (their state when the gesture began) by a handle movement in world units.
 * `fit` adjusts notes and text to their content.
 */
export function resizeElements(
  starts: CanvasElement[],
  handle: Handle,
  dx: number,
  dy: number,
  fit: (el: CanvasElement) => CanvasElement,
): CanvasElement[] {
  const start = boundsOf(starts);
  const first = starts[0];
  if (!start || !first) return [];
  const sideOnly = handle === "e" || handle === "w";
  const single = starts.length === 1;
  const keepRatio = !single || resizeWay(first) !== "free";
  const minScale = Math.min(1, Math.max(...starts.map(smallestScale)));
  const box = resizeRect(start, handle, dx, dy, keepRatio, minScale, single ? minWidth(first) : MIN_SIZE);

  // Content can force a size of its own. The edge opposite the handle must still not move.
  const anchored = (el: CanvasElement): CanvasElement => {
    const fitted = fit(el);
    return {
      ...fitted,
      x: handle.includes("w") ? box.x + box.width - fitted.width : box.x,
      y: handle.includes("n") ? box.y + box.height - fitted.height : box.y,
    };
  };

  if (single && first.type === "text") {
    if (sideOnly) return [anchored({ ...first, ...box, autoWidth: false })];
    return [anchored({ ...first, ...box, fontSize: (first.fontSize * box.width) / start.width })];
  }
  // From a corner, the text of a note grows with it. The sides only give it more room.
  if (first.type === "note" && single && !sideOnly) return [anchored({ ...withTextSize(first, ((first.size ?? 1) * box.width) / start.width), ...box })];
  if (single && !keepRatio) return [anchored({ ...first, ...box })];
  if (single && resizeWay(first) === "width") return [anchored({ ...first, ...box })];

  const scale = box.width / start.width;
  const place = (p: { x: number; y: number }) => ({
    x: box.x + (p.x - start.x) * scale,
    y: box.y + (p.y - start.y) * scale,
  });
  return starts.map((el) => {
    if (el.type === "arrow") return withEnds(el, place(el.start), place(el.end));
    const scaled = {
      ...el,
      ...place(el),
      width: el.width * scale,
      // Cards keep their height, their contents do not scale.
      height: resizeWay(el) === "width" ? el.height : el.height * scale,
    };
    if (scaled.type === "note") return fit(withTextSize(scaled, (scaled.size ?? 1) * scale));
    return fit(scaled.type === "text" ? { ...scaled, fontSize: scaled.fontSize * scale } : scaled);
  });
}
