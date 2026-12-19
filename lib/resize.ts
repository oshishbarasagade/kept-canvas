import { boundsOf, type Handle, MIN_SIZE, resizeRect } from "./geometry";
import type { CanvasElement } from "./types";

const MIN_FONT = 8;

/** Media, text and groups scale as a whole. Only a single note changes shape freely. */
const scales = (els: CanvasElement[]) => els.length > 1 || els[0]?.type !== "note";

const smallestScale = (el: CanvasElement) =>
  el.type === "text" ? MIN_FONT / el.fontSize : MIN_SIZE / Math.min(el.width, el.height);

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
  const keepRatio = scales(starts);
  const minScale = Math.min(1, Math.max(...starts.map(smallestScale)));
  const box = resizeRect(start, handle, dx, dy, keepRatio, minScale);

  // Content can force a size of its own. The edge opposite the handle must still not move.
  const anchored = (el: CanvasElement): CanvasElement => {
    const fitted = fit(el);
    return {
      ...fitted,
      x: handle.includes("w") ? box.x + box.width - fitted.width : box.x,
      y: handle.includes("n") ? box.y + box.height - fitted.height : box.y,
    };
  };

  if (starts.length === 1 && !keepRatio) return [anchored({ ...first, ...box })];
  if (starts.length === 1 && first.type === "text") {
    if (sideOnly) return [anchored({ ...first, ...box, autoWidth: false })];
    return [anchored({ ...first, ...box, fontSize: (first.fontSize * box.width) / start.width })];
  }

  const scale = box.width / start.width;
  return starts.map((el) => {
    const scaled = {
      ...el,
      x: box.x + (el.x - start.x) * scale,
      y: box.y + (el.y - start.y) * scale,
      width: el.width * scale,
      height: el.height * scale,
    };
    return fit(scaled.type === "text" ? { ...scaled, fontSize: scaled.fontSize * scale } : scaled);
  });
}
