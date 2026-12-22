import Konva from "konva";
import { connectMeasure, getState, useStore } from "./store";
import { type Look, lookOf } from "./style";
import type { CanvasElement, NoteElement, Size, TextElement, TodoElement } from "./types";

export const LINE_HEIGHT = 1.45;
export const NOTE = { padding: 18, width: 240, height: 160 };
/** To-do lists: room on the left for the boxes, and more air between the lines. */
export const TODO = { padding: 16, box: 30, width: 260, lineHeight: 1.8 };
export const TEXT = { fontSize: 24, width: 12 };

Konva.legacyTextRendering = false;
let ruler: Konva.Text | null = null;

export function currentLook(): Look {
  const { settings, shownFont } = getState();
  return lookOf(settings, shownFont);
}

function measure(text: string, fontSize: number, width?: number, lineHeight = LINE_HEIGHT): Size {
  ruler ??= new Konva.Text();
  ruler.setAttrs({
    lineHeight,
    text: text || " ",
    fontFamily: currentLook().font,
    fontSize,
    width: width ?? "auto",
    wrap: width ? "word" : "none",
  } as Konva.TextConfig);
  return { width: ruler.getWidth(), height: ruler.getHeight() };
}

/** Notes never get smaller than their text, so nothing is cut off. */
export function fitNote(el: NoteElement): NoteElement {
  const width = Math.max(el.width - NOTE.padding * 2, 1);
  const needed = measure(el.text, currentLook().noteSize, width).height;
  return { ...el, height: Math.max(el.height, Math.ceil(needed + NOTE.padding * 2)) };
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
  Math.max(el.width - TODO.padding * 2 - TODO.box, 1);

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

export function fit<T extends CanvasElement>(el: T): T {
  if (el.type === "note") return fitNote(el) as T;
  if (el.type === "text") return fitText(el) as T;
  if (el.type === "todo") return fitTodo(el) as T;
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
  useStore.setState((s) => ({
    elements: Object.fromEntries(Object.entries(s.elements).map(([id, el]) => [id, fit(el)])),
  }));
}

connectMeasure(fit);
