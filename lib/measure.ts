import Konva from "konva";
import { getState, useStore } from "./store";
import { type Look, lookOf } from "./style";
import type { CanvasElement, NoteElement, Size, TextElement } from "./types";

export const LINE_HEIGHT = 1.45;
export const NOTE = { padding: 18, width: 240, height: 160 };
export const TEXT = { fontSize: 24, width: 12 };

Konva.legacyTextRendering = false;
let ruler: Konva.Text | null = null;

export function currentLook(): Look {
  const { settings, shownFont } = getState();
  return lookOf(settings, shownFont);
}

function measure(text: string, fontSize: number, width?: number): Size {
  ruler ??= new Konva.Text({ lineHeight: LINE_HEIGHT });
  ruler.setAttrs({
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

export function fit<T extends CanvasElement>(el: T): T {
  if (el.type === "note") return fitNote(el) as T;
  if (el.type === "text") return fitText(el) as T;
  return el;
}

/**
 * Adjusts all items to the current font. This is not saved: it follows from the settings,
 * and with the old font the items get their old size back.
 */
export function refit() {
  useStore.setState((s) => ({
    elements: Object.fromEntries(Object.entries(s.elements).map(([id, el]) => [id, fit(el)])),
  }));
}
