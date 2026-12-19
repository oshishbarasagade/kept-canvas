import type { DrawElement, Point } from "./types";

/** Drops points that do not change the line visibly (Ramer, Douglas and Peucker). */
export function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points;
  const keep = new Set([0, points.length - 1]);
  const ranges: [number, number][] = [[0, points.length - 1]];
  for (let range = ranges.pop(); range; range = ranges.pop()) {
    const [from, to] = range;
    let worst = 0;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const d = distanceToSegment(points[i]!, points[from]!, points[to]!);
      if (d > worst) [worst, at] = [d, i];
    }
    if (worst <= tolerance) continue;
    keep.add(at);
    ranges.push([from, at], [at, to]);
  }
  return points.filter((_, i) => keep.has(i));
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Box and relative points of a line through `points`. */
export function fromPoints(points: Point[]): Pick<DrawElement, "x" | "y" | "width" | "height" | "points"> {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = xs.reduce((a, b) => Math.min(a, b));
  const y = ys.reduce((a, b) => Math.min(a, b));
  const width = Math.max(xs.reduce((a, b) => Math.max(a, b)) - x, 1);
  const height = Math.max(ys.reduce((a, b) => Math.max(a, b)) - y, 1);
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  return { x, y, width, height, points: points.flatMap((p) => [round((p.x - x) / width), round((p.y - y) / height)]) };
}

export function toPoints(el: DrawElement): Point[] {
  const result: Point[] = [];
  for (let i = 0; i < el.points.length; i += 2) {
    result.push({ x: el.x + el.points[i]! * el.width, y: el.y + el.points[i + 1]! * el.height });
  }
  return result;
}
