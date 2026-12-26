import Konva from "konva";
import { connectMeasure, getState, useStore } from "./store";
import { type Look, lookOf } from "./style";
import { pointAt } from "./connect";
import { parseRich, isRich, type Run } from "./rich";
import { hostOf } from "./url";
import type { ArrowElement, CanvasElement, LinkElement, PlanElement, Rect, TableElement, NoteElement, Size, TextElement, TodoElement } from "./types";

export const LINE_HEIGHT = 1.45;
export const NOTE = { padding: 18, width: 240, height: 160 };
/** To-do lists: room on the left for the boxes, and more air between the lines. */
export const TODO = { padding: 16, box: 30, width: 260, lineHeight: 1.8 };
export const TEXT = { fontSize: 24, width: 12 };

Konva.legacyTextRendering = false;
let ruler: Konva.Text | null = null;

export function currentLook(): Look {
  const { settings, shownFont } = getState();
  return lookOf(settings, shownFont, getState().today);
}

export function measure(text: string, fontSize: number, width?: number, lineHeight = LINE_HEIGHT, fontStyle = "normal"): Size {
  ruler ??= new Konva.Text();
  ruler.setAttrs({
    lineHeight,
    text: text || " ",
    fontFamily: currentLook().font,
    fontSize,
    fontStyle,
    width: width ?? "auto",
    wrap: width ? "word" : "none",
  } as Konva.TextConfig);
  return { width: ruler.getWidth(), height: ruler.getHeight() };
}

/** Notes never get smaller than their text, so nothing is cut off. */
/** Font size and margin of a note. Both grow with its text. */
export const notePadding = (el: NoteElement) => NOTE.padding * (el.size ?? 1);
export const noteFont = (el: NoteElement) => currentLook().noteSize * (el.size ?? 1);

export function fitNote(el: NoteElement): NoteElement {
  const padding = notePadding(el);
  const width = Math.max(el.width - padding * 2, 1);
  // Formatted notes also have room for their text with all marks, which is what the user edits.
  const needed = Math.max(measure(el.text, noteFont(el), width).height, layoutNote(el)?.height ?? 0);
  return { ...el, height: Math.max(el.height, Math.ceil(needed + padding * 2)) };
}

/** A piece of formatted text, from the top left of the text. */
export type Piece = {
  x: number;
  y: number;
  /** The box of the text. Only pieces of a whole paragraph wrap inside it. */
  width: number;
  height: number;
  text: string;
  size: number;
  bold: boolean;
  link?: string;
};
type NoteLayout = { pieces: Piece[]; bullets: { x: number; y: number }[]; height: number };

const layouts = new Map<string, NoteLayout | null>();
const BULLET = 16;

/** Where the parts of a formatted note go, or null if it is plain. */
export function layoutNote(el: NoteElement): NoteLayout | null {
  const look = currentLook();
  const width = Math.max(el.width - notePadding(el) * 2, 1);
  const key = `${look.font}|${noteFont(el)}|${width}|${el.text}`;
  let layout = layouts.get(key);
  if (layout === undefined) {
    layout = isRich(el.text) ? buildLayout(el.text, width, noteFont(el), el.size ?? 1) : null;
    if (layouts.size > 500) layouts.clear();
    layouts.set(key, layout);
  }
  return layout;
}

function buildLayout(text: string, width: number, noteSize: number, scale: number): NoteLayout {
  const layout: NoteLayout = { pieces: [], bullets: [], height: 0 };
  for (const { kind, runs } of parseRich(text)) {
    const heading = kind === "heading";
    const size = heading ? (scale === 1 ? Math.round(noteSize * 1.35) : noteSize * 1.35) : noteSize;
    const line = size * LINE_HEIGHT;
    const x = kind === "bullet" ? BULLET * scale : 0;
    const room = Math.max(width - x, 1);
    const y = layout.height;
    if (x) layout.bullets.push({ x: 4 * scale, y: y + line / 2 });
    const only = runs.length === 1 && !runs[0]!.link ? runs[0]! : null;
    if (only) {
      const bold = heading || !!only.bold;
      const { height } = measure(only.text, size, room, LINE_HEIGHT, bold ? "600" : "normal");
      layout.pieces.push({ x, y, width: room, height, text: only.text, size, bold });
      layout.height += height;
    } else {
      const lines = wrapRuns(runs, room, size, heading);
      lines.forEach((pieces, i) => layout.pieces.push(...pieces.map((p) => ({ ...p, x: p.x + x, y: y + i * line }))));
      layout.height += lines.length * line;
    }
  }
  return layout;
}

/** Breaks words of different looks into lines. */
function wrapRuns(runs: Run[], room: number, size: number, heading: boolean): Piece[][] {
  const lines: Piece[][] = [[]];
  let x = 0;
  let last: Run | null = null;
  for (const run of runs) {
    const bold = heading || !!run.bold;
    const widthOf = (text: string) => measure(text, size, undefined, LINE_HEIGHT, bold ? "600" : "normal").width;
    for (const word of run.text.split(/(\s+)/).filter(Boolean)) {
      const space = !word.trim();
      let rest = word;
      while (rest) {
        let part = rest;
        if (!space && x + widthOf(part) > room) {
          if (x > 0) {
            lines.push([]);
            x = 0;
            last = null;
            continue;
          }
          // Longer than a whole line.
          while (part.length > 1 && widthOf(part) > room) part = part.slice(0, -1);
        }
        rest = rest.slice(part.length);
        if (space && x === 0 && lines.length > 1) continue;
        const line = lines.at(-1)!;
        const before = line.at(-1);
        if (last === run && before) {
          before.text += part;
          before.width = widthOf(before.text);
          x = before.x + before.width;
        } else {
          const width = widthOf(part);
          line.push({ x, y: 0, width, height: size * LINE_HEIGHT, text: part, size, bold, ...(run.link && { link: run.link }) });
          x += width;
        }
        last = run;
      }
    }
  }
  return lines;
}

/** Text boxes are always exactly as high as their text. */
export function fitText(el: TextElement): TextElement {
  if (!el.autoWidth) {
    return { ...el, height: measure(el.text, el.fontSize, el.width).height };
  }
  const { width, height } = measure(el.text, el.fontSize);
  // One spare pixel keeps rounding from wrapping the last word.
  return { ...el, width: Math.max(Math.ceil(width) + 1, TEXT.width), height };
}

export const todoTextWidth = (el: TodoElement) =>
  Math.max(el.width - TODO.padding * 2 - TODO.box - dueWidth(el), 1);

/** Room on the right for dates, if any task has one. */
export const dueWidth = ({ items }: Pick<TodoElement, "items">) =>
  (items.some((item) => item.time) ? 134 : items.some((item) => item.due) ? 78 : 0) +
  (items.some((item) => item.repeat) ? 14 : 0);

/** Position of every task below the top of the list. Long tasks take several lines. */
export function todoRows(el: TodoElement): { top: number; height: number }[] {
  let top = TODO.padding;
  return el.items.map((item) => {
    const { height } = measure(item.text, currentLook().noteSize, todoTextWidth(el), TODO.lineHeight);
    const row = { top, height };
    top += height;
    return row;
  });
}

/** Lists are always exactly as high as their tasks. */
function fitTodo(el: TodoElement): TodoElement {
  const last = todoRows(el).at(-1)!;
  return { ...el, height: Math.ceil(last.top + last.height + TODO.padding) };
}

export const TABLE = { x: 10, y: 8, width: 360, column: 56 };
export const COUNTDOWN = { width: 250, height: 138 };
export const MONEY = { width: 280, height: 190 };
/** Habits: a head, one line for each of them, and the boxes of half a year. */
export const PLAN = { width: 340, top: 128, row: 25, grid: 118, weeks: 26 };
export const planHeight = (el: PlanElement) => (el.habits.some((habit) => !habit.ended) ? PLAN.top + el.habits.filter((habit) => !habit.ended).length * PLAN.row + PLAN.grid : 110);
export const BOARD = { width: 250, height: 72 };

/** Position of every row below the top of a table. The highest cell decides. */
export function tableRows(el: TableElement): { top: number; height: number }[] {
  const width = Math.max(el.width / el.cells[0]!.length - TABLE.x * 2, 1);
  let top = 0;
  return el.cells.map((cells, i) => {
    const style = i ? "normal" : "600";
    const height = Math.max(...cells.map((cell) => measure(cell, currentLook().noteSize, width, LINE_HEIGHT, style).height));
    const row = { top, height: Math.ceil(height) + TABLE.y * 2 };
    top += row.height;
    return row;
  });
}

function fitTable(el: TableElement): TableElement {
  const wide = { ...el, width: Math.max(el.width, el.cells[0]!.length * TABLE.column) };
  const last = tableRows(wide).at(-1)!;
  return { ...wide, height: last.top + last.height };
}

export const ARROW_TEXT = 14;

/** The box of the text on an arrow, or null. */
export function arrowLabel(el: ArrowElement): Rect | null {
  if (!el.text) return null;
  const size = measure(el.text, ARROW_TEXT);
  const width = size.width + 16;
  const height = size.height + 6;
  const middle = pointAt(el, 0.5);
  return { x: middle.x - width / 2, y: middle.y - height / 2, width, height };
}

/** The tags below an item. */
export const LABEL = { size: 11.5, height: 20, gap: 4, top: 7 };
export function labelPlaces(el: CanvasElement): (Rect & { text: string })[] {
  let x = el.x;
  return (el.labels ?? []).map(({ text }) => {
    const width = measure(text, LABEL.size, undefined, LINE_HEIGHT, "600").width + 16;
    const place = { x, y: el.y + el.height + LABEL.top, width, height: LABEL.height, text };
    x += width + LABEL.gap;
    return place;
  });
}

export const LINK = { width: 340, height: 92, padding: 20, title: 17, text: 13.5, lineHeight: 1.35 };

export const linkTitle = (el: LinkElement) => el.title || el.preview?.title || hostOf(el.url);

/** Where the parts of a link are, from its top. Parts that are not shown have no height. */
export function linkLayout(el: LinkElement) {
  const { padding, title, text, lineHeight } = LINK;
  const width = Math.max(el.width - padding * 2, 1);
  const lines = (value: string, size: number, most: number, style?: string) => {
    const line = size * lineHeight;
    // A little more than the lines, or rounding would drop the last one.
    return value ? Math.min(measure(value, size, width, lineHeight, style).height, line * most) + 0.5 : 0;
  };
  const ratio = Math.min(2.4, Math.max(0.8, el.preview?.ratio ?? 1.9));
  const picture = el.assetId && !el.hidePicture ? Math.round(el.width / ratio) : 0;
  const info = !picture || !el.hideInfo;
  const address = picture + padding;
  const titleTop = address + 27;
  const titleHeight = info ? lines(linkTitle(el), title, 2, "600") : 0;
  const textTop = titleTop + titleHeight + 8;
  const textHeight = info ? lines(el.preview?.description ?? "", text, 3) : 0;
  const infoEnd = !info ? picture : (textHeight ? textTop + textHeight : titleTop + titleHeight) + padding;
  const captionTop = infoEnd + (info ? 2 : 14);
  const captionHeight = lines(el.caption ?? "", text, 6);
  const height = Math.ceil(captionHeight ? captionTop + captionHeight + (info ? padding : 14) : infoEnd);
  return { width, picture, info, address, titleTop, titleHeight, textTop, textHeight, captionTop, captionHeight, height };
}

export function fit<T extends CanvasElement>(el: T): T {
  if (el.type === "note") return fitNote(el) as T;
  if (el.type === "text") return fitText(el) as T;
  if (el.type === "todo") return fitTodo(el) as T;
  if (el.type === "table") return fitTable(el) as T;
  if (el.type === "board") return { ...el, height: BOARD.height };
  if (el.type === "plan") return { ...el, height: Math.round((planHeight(el) * el.width) / PLAN.width) };
  if (el.type === "link") return { ...el, height: linkLayout(el).height };
  return el;
}

/**
 * Adjusts all items to the current font. This is not saved: it follows from the settings,
 * and with the old font the items get their old size back.
 */
export function refit() {
  // The ruler remembers its last text, measured before the font was there.
  ruler?.destroy();
  ruler = null;
  layouts.clear();
  useStore.setState((s) => ({
    elements: Object.fromEntries(Object.entries(s.elements).map(([id, el]) => [id, fit(el)])),
  }));
}

connectMeasure(fit);
