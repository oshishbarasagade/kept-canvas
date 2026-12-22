import { centerOf, contains } from "./geometry";
import type { CanvasElement } from "./types";

/** Adds everything that is in a group with one of `ids`. */
export function withGroups(ids: string[], elements: Record<string, CanvasElement>): string[] {
  const groups = new Set(ids.flatMap((id) => elements[id]?.group ?? []));
  if (!groups.size) return ids;
  const members = Object.values(elements).filter((el) => el.group && groups.has(el.group) && !el.locked);
  return [...new Set([...ids, ...members.map((el) => el.id)])];
}

/**
 * Adds the contents of frames. An item belongs to a frame while its middle is inside,
 * so there is nothing to assign: items join and leave by being moved.
 */
export function withContents(els: CanvasElement[], all: Iterable<CanvasElement>): CanvasElement[] {
  const result = new Map(els.map((el) => [el.id, el]));
  const queue = els.filter((el) => el.type === "frame");
  const others = [...all];
  for (let frame = queue.pop(); frame; frame = queue.pop()) {
    for (const el of others) {
      if (result.has(el.id) || !contains(frame, centerOf(el))) continue;
      // A frame around this one is not part of it, even if their middles match.
      if (el.type === "frame" && el.width * el.height >= frame.width * frame.height) continue;
      result.set(el.id, el);
      if (el.type === "frame") queue.push(el);
    }
  }
  return [...result.values()];
}
