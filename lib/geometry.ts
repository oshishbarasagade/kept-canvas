import type { CanvasElement, Point, Rect, Size, Viewport } from "./types";

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;
export const MIN_SIZE = 24;

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export const toWorld = (p: Point, v: Viewport): Point => ({
  x: (p.x - v.x) / v.zoom,
  y: (p.y - v.y) / v.zoom,
});

export const toScreen = (p: Point, v: Viewport): Point => ({
  x: p.x * v.zoom + v.x,
  y: p.y * v.zoom + v.y,
});

/** Zooms so that the world point under `anchor` (screen space) stays put. */
export function zoomAt(v: Viewport, anchor: Point, zoom: number): Viewport {
  const next = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const world = toWorld(anchor, v);
  return { zoom: next, x: anchor.x - world.x * next, y: anchor.y - world.y * next };
}

export const visibleWorld = (v: Viewport, screen: Size, margin = 0): Rect => {
  const { x, y } = toWorld({ x: 0, y: 0 }, v);
  const width = screen.width / v.zoom;
  const height = screen.height / v.zoom;
  return {
    x: x - width * margin,
    y: y - height * margin,
    width: width * (1 + margin * 2),
    height: height * (1 + margin * 2),
  };
};

export const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

export const contains = (r: Rect, p: Point) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

export const centerOf = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

export function boundsOf(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}

/** Topmost element under a world point. */
export function hitTest(elements: Iterable<CanvasElement>, p: Point): CanvasElement | null {
  let hit: CanvasElement | null = null;
  for (const el of elements) if (contains(el, p) && (!hit || el.z >= hit.z)) hit = el;
  return hit;
}

/** Viewport that frames `r`, never magnifying past 100%. */
export function fitRect(
  r: Rect,
  screen: Size,
  padding = Math.min(96, screen.width * 0.08),
): Viewport {
  const zoom = clamp(
    Math.min(
      Math.max(screen.width - padding * 2, 80) / r.width,
      Math.max(screen.height - padding * 2, 80) / r.height,
      1,
    ),
    MIN_ZOOM,
    MAX_ZOOM,
  );
  const c = centerOf(r);
  return { zoom, x: screen.width / 2 - c.x * zoom, y: screen.height / 2 - c.y * zoom };
}

export type Handle = "nw" | "ne" | "se" | "sw" | "e" | "w";

/**
 * Moves one handle of `start` by (dx, dy). The opposite side stays fixed.
 * With `keepRatio` the box scales uniformly and never below `minScale`.
 */
export function resizeRect(
  start: Rect,
  handle: Handle,
  dx: number,
  dy: number,
  keepRatio: boolean,
  minScale = 0,
): Rect {
  const west = handle.includes("w");
  const north = handle.includes("n");
  const sideOnly = handle === "e" || handle === "w";
  let width = start.width + (west ? -dx : dx);
  let height = sideOnly ? start.height : start.height + (north ? -dy : dy);

  if (keepRatio && !sideOnly) {
    // Project the pointer on the diagonal so both axes contribute evenly.
    const { width: w, height: h } = start;
    const scale = Math.max((width * w + height * h) / (w * w + h * h), minScale);
    width = w * scale;
    height = h * scale;
  } else {
    width = Math.max(width, MIN_SIZE);
    height = sideOnly ? height : Math.max(height, MIN_SIZE);
  }
  return {
    x: west ? start.x + start.width - width : start.x,
    y: north ? start.y + start.height - height : start.y,
    width,
    height,
  };
}

/** Lays files out in centred rows of four around a point. */
export function layoutAround(sizes: Size[], center: Point, gap = 24, perRow = 4): Rect[] {
  const rects: Rect[] = [];
  let y = 0;
  for (let i = 0; i < sizes.length; i += perRow) {
    const row = sizes.slice(i, i + perRow);
    const rowWidth = row.reduce((sum, s) => sum + s.width, 0) + gap * (row.length - 1);
    let x = -rowWidth / 2;
    for (const s of row) {
      rects.push({ x, y, ...s });
      x += s.width + gap;
    }
    y += Math.max(...row.map((s) => s.height)) + gap;
  }
  const total = y - gap;
  return rects.map((r) => ({ ...r, x: r.x + center.x, y: r.y + center.y - total / 2 }));
}

/** A line at `at` on the given axis, reaching from `from` to `to` on the other one. */
export type Guide = { axis: "x" | "y"; at: number; from: number; to: number };

const edges = (start: number, size: number) => [start, start + size / 2, start + size];

/**
 * Aligns the edges and centre of a moving box with those of other boxes.
 * Returns the correction to apply and the lines to show for it.
 */
export function snap(box: Rect, others: Rect[], threshold: number) {
  const shift = { x: 0, y: 0 };
  for (const [axis, size] of [["x", "width"], ["y", "height"]] as const) {
    let best = threshold;
    for (const other of others) {
      for (const a of edges(box[axis], box[size])) {
        for (const b of edges(other[axis], other[size])) {
          if (Math.abs(b - a) >= best) continue;
          best = Math.abs(b - a);
          shift[axis] = b - a;
        }
      }
    }
  }

  const moved = { ...box, x: box.x + shift.x, y: box.y + shift.y };
  const guides = new Map<string, Guide>();
  for (const [axis, size, cross, crossSize] of [
    ["x", "width", "y", "height"],
    ["y", "height", "x", "width"],
  ] as const) {
    for (const other of others) {
      const aligned = edges(moved[axis], moved[size]).filter((at) =>
        edges(other[axis], other[size]).some((b) => Math.abs(b - at) < 0.01),
      );
      // With both edges in line, the centre is too. A third line would only cross the content.
      const lines = aligned.length === 3 ? [aligned[0]!, aligned[2]!] : aligned;
      for (const at of lines) {
        const key = `${axis}${at.toFixed(2)}`;
        const line = guides.get(key);
        const from = Math.min(moved[cross], other[cross], line?.from ?? Infinity);
        const to = Math.max(
          moved[cross] + moved[crossSize],
          other[cross] + other[crossSize],
          line?.to ?? -Infinity,
        );
        guides.set(key, { axis, at, from, to });
      }
    }
  }
  return { ...shift, guides: [...guides.values()] };
}
