import type { Appearance, ColoredType, NoteColor } from "./types";

/** Looks of canvas items, shared by the screen, the text editor and image export. */
export const RADIUS = 6;
export const TILE = "#2b2c32";
export const TILE_TEXT = "#9a999d";

export const PAPER: Record<NoteColor, { label: string; fill: string; ink: string }> = {
  paper: { label: "Paper", fill: "#efeee9", ink: "#26272c" },
  sand: { label: "Sand", fill: "#efdfbb", ink: "#2d2820" },
  rose: { label: "Rose", fill: "#eccdc6", ink: "#302523" },
  sage: { label: "Sage", fill: "#cddbc8", ink: "#232a22" },
  sky: { label: "Sky", fill: "#c8d8e5", ink: "#20272d" },
  graphite: { label: "Graphite", fill: "#3a3b43", ink: "#ecebe7" },
};

/** Line colours, readable on dark and on light canvases. The first one follows the canvas. */
const LINES: Record<Exclude<NoteColor, "paper">, string> = {
  sand: "#cfa54b",
  rose: "#d8806f",
  sage: "#74a66d",
  sky: "#659cc6",
  graphite: "#7d7e88",
};

export const FONT_LIST: Record<Appearance["font"], { label: string; family: string | null }> = {
  inter: { label: "Inter", family: "Inter" },
  geist: { label: "Geist", family: "Geist" },
  "dm-sans": { label: "DM Sans", family: "DM Sans" },
  roboto: { label: "Roboto", family: "Roboto" },
  jakarta: { label: "Plus Jakarta Sans", family: "Plus Jakarta Sans" },
  system: { label: "System Default", family: null },
};

const SYSTEM_FONTS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

export const fontStack = (font: Appearance["font"]) => {
  const { family } = FONT_LIST[font];
  return family ? `'${family}', ${SYSTEM_FONTS}` : SYSTEM_FONTS;
};

const NOTE_SIZES: Record<Appearance["fontSize"], number> = { small: 13, medium: 15, large: 18 };

export const BACKGROUNDS = { dark: "#202127", light: "#f2f1ed" };

export const backgroundOf = (background: string) =>
  BACKGROUNDS[background as keyof typeof BACKGROUNDS] ?? background;

export function isLightColor(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 140;
}

/** Everything about the appearance that changes how items are drawn. */
export type Look = {
  font: string;
  noteSize: number;
  background: string;
  ink: string;
  muted: string;
  card: string;
  cardLine: string;
  area: string;
  areaLine: string;
};

const ON_DARK = {
  ink: "#ecebe7",
  muted: "#a3a29f",
  card: "#2d2e35",
  cardLine: "rgba(255,255,255,0.09)",
  area: "rgba(255,255,255,0.028)",
  areaLine: "rgba(255,255,255,0.16)",
};
const ON_LIGHT = {
  ink: "#26272c",
  muted: "#6b6a6e",
  card: "#ffffff",
  cardLine: "rgba(0,0,0,0.1)",
  area: "rgba(0,0,0,0.025)",
  areaLine: "rgba(0,0,0,0.18)",
};

/** `font` is the loaded one, which can lag behind the setting for a moment. */
export function lookOf(settings: Pick<Appearance, "fontSize" | "background">, font: Appearance["font"]): Look {
  const background = backgroundOf(settings.background);
  return {
    font: fontStack(font),
    noteSize: NOTE_SIZES[settings.fontSize],
    background,
    ...(isLightColor(background) ? ON_LIGHT : ON_DARK),
  };
}

/** On light canvases, plain paper would disappear. There it is white with a fine outline. */
export function paperOf(el: { color?: NoteColor }, look: Look) {
  const color = el.color ?? "paper";
  const { fill, ink } = PAPER[color];
  const light = look.ink === ON_LIGHT.ink;
  return {
    fill: light && color === "paper" ? "#ffffff" : fill,
    ink,
    line: light ? look.cardLine : undefined,
  };
}

export const lineColor = (color: NoteColor | undefined, look: Look) =>
  color && color !== "paper" ? LINES[color] : look.ink;

/** Frames get a hint of their colour, so that what is in them stays readable. */
export function frameOf(el: { color?: NoteColor }, look: Look) {
  if (!el.color || el.color === "paper") return { fill: look.area, line: look.areaLine, title: look.muted };
  const line = lineColor(el.color, look);
  return { fill: `${line}24`, line: `${line}a6`, title: line };
}

/** Colour of a swatch for the given kind of item. */
export const swatchOf = (type: ColoredType, color: NoteColor, look: Look) =>
  type === "note" || type === "todo" ? PAPER[color].fill : lineColor(color, look);
