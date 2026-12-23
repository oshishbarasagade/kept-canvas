import { centerOf, contains } from "./geometry";
import { moveElement } from "./resize";
import type { CanvasElement, Changes, FrameElement, Point, Rect } from "./types";

/** Frames that keep their contents in a column, as on a Kanban board. */
export const COLUMN = { width: 280, padding: 12, gap: 10, foot: 46, least: 200 };

/** The place at the end of a column where a card can be added. */
export const columnFoot = (el: Rect): Rect => ({
  x: el.x + 6,
  y: el.y + el.height - 40,
  width: el.width - 12,
  height: 34,
});

const middle = (el: CanvasElement) => centerOf(el).y;

/** An item is in a column with its middle, or with its top if it is long. */
const isIn = (column: Rect, el: CanvasElement) => {
  const center = centerOf(el);
  return contains(column, center) || (contains(column, { x: center.x, y: el.y }) && el.y > column.y);
};

/** Where the next card goes. */
export function nextInColumn(column: FrameElement, elements: Iterable<CanvasElement>): Point {
  const last = inColumn(column, elements).at(-1);
  return { x: column.x + COLUMN.padding, y: last ? last.y + last.height + COLUMN.gap : column.y + COLUMN.padding };
}

/** What lies in a column, from top to bottom. Everything else stays as it is: stickers and drawings on
 * the cards, arrows, other frames, and what is locked or belongs to a group. */
export const inColumn = (column: FrameElement, elements: Iterable<CanvasElement>) =>
  [...elements]
    .filter((el) => !el.locked && !el.group && !["arrow", "draw", "frame", "emoji"].includes(el.type) && isIn(column, el))
    .sort((a, b) => middle(a) - middle(b) || a.z - b.z);

/** Cards become as wide as the column. Pictures only get smaller, and keep their shape. */
function toWidth(el: CanvasElement, width: number, fit: (el: CanvasElement) => CanvasElement): CanvasElement {
  if (el.width === width) return el;
  if (["note", "todo", "table", "link", "audio", "board"].includes(el.type)) return fit({ ...el, width });
  if (el.width < width) return el;
  if (el.type === "text") return fit({ ...el, width, autoWidth: false });
  return { ...el, width, height: (el.height * width) / el.width };
}

/** Everything that has to move or grow for all columns to be in order. */
export function columnChanges(elements: Record<string, CanvasElement>, fit: (el: CanvasElement) => CanvasElement): Changes {
  const all = Object.values(elements);
  const columns = all.filter((el): el is FrameElement => el.type === "frame" && !!el.stack && !el.locked);
  const changes: Changes = {};
  for (const column of columns) {
    const { padding, gap, foot, least } = COLUMN;
    let y = column.y + padding;
    for (const el of inColumn(column, all)) {
      // An item in two columns that overlap belongs to the first one.
      if (el.id in changes) continue;
      const sized = toWidth(el, column.width - padding * 2, fit);
      const placed = moveElement(sized, column.x + padding - sized.x, y - sized.y);
      if (placed.x !== el.x || placed.y !== el.y || placed.width !== el.width || placed.height !== el.height) {
        changes[el.id] = placed;
      }
      y += placed.height + gap;
    }
    const height = Math.max(least, y - gap + foot + 4 - column.y);
    if (height !== column.height) changes[column.id] = { ...column, height };
  }
  return changes;
}
