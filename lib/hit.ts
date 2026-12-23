import { columnFoot } from "./columns";
import { pathOf } from "./connect";
import { distanceToSegment, toPoints } from "./draw";
import { contains } from "./geometry";
import { arrowLabel } from "./measure";
import type { CanvasElement, Point } from "./types";

/** Height of the title above a frame. */
export const FRAME_TITLE = 26;

/** Whether `p` touches what is visible of an item. `slack` makes thin lines easier to hit. */
export function touches(el: CanvasElement, p: Point, slack: number): boolean {
  if (el.type === "arrow") {
    const near = slack + Math.max(2, (el.stroke ?? 2) / 2);
    const path = pathOf(el);
    const label = arrowLabel(el);
    if (label && contains(label, p)) return true;
    return path.some((a, i) => i > 0 && distanceToSegment(p, path[i - 1]!, a) <= near);
  }
  if (el.type === "draw") {
    const near = slack + el.stroke / 2;
    const { x, y, width, height } = el;
    if (!contains({ x: x - near, y: y - near, width: width + near * 2, height: height + near * 2 }, p)) return false;
    const points = toPoints(el);
    return points.some((a, i) => i > 0 && distanceToSegment(p, points[i - 1]!, a) <= near);
  }
  if (el.type === "shape" && el.kind === "ellipse") {
    const rx = el.width / 2 || 1;
    const ry = el.height / 2 || 1;
    return ((p.x - el.x - rx) / rx) ** 2 + ((p.y - el.y - ry) / ry) ** 2 <= 1;
  }
  if (el.type === "frame") {
    // Only the title and the border, so that items can be selected inside the frame.
    const title = { x: el.x, y: el.y - FRAME_TITLE, width: el.width, height: FRAME_TITLE };
    const inner = { x: el.x + slack, y: el.y + slack, width: el.width - slack * 2, height: el.height - slack * 2 };
    return contains(title, p) || (contains(el, p) && !contains(inner, p)) || (!!el.stack && contains(columnFoot(el), p));
  }
  return contains(el, p);
}

/** Topmost element under a world point. */
export function hitTest(elements: Iterable<CanvasElement>, p: Point, slack = 0): CanvasElement | null {
  let hit: CanvasElement | null = null;
  for (const el of elements) if ((!hit || el.z >= hit.z) && touches(el, p, slack)) hit = el;
  return hit;
}
