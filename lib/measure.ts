import Konva from "konva";
import { connectMeasure, getState, useStore } from "./store";
import { type Look, lookOf } from "./style";
import { hostOf } from "./url";
import type { CanvasElement, LinkElement, NoteElement, Size, TextElement, TodoElement } from "./types";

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

function measure(text: string, fontSize: number, width?: number, lineHeight = LINE_HEIGHT, fontStyle = "normal"): Size {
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
  useStore.setState((s) => ({
    elements: Object.fromEntries(Object.entries(s.elements).map(([id, el]) => [id, fit(el)])),
  }));
}

connectMeasure(fit);
