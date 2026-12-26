import { today } from "./dates";
import type { Appearance, Color, ColoredType, NoteColor } from "./types";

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

/** Income and expenses. Also told apart by people who can't see red or green. */
export const MONEY_COLORS = { in: "#199e70", out: "#d95926" };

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
  /** Titles of links. */
  accent: string;
  area: string;
  areaLine: string;
  /** The current day, for the dates of tasks. */
  today: string;
};

const ON_DARK = {
  ink: "#ecebe7",
  muted: "#a3a29f",
  card: "#2d2e35",
  cardLine: "rgba(255,255,255,0.09)",
  accent: "#ff7d5e",
  area: "rgba(255,255,255,0.028)",
  areaLine: "rgba(255,255,255,0.16)",
};
const ON_LIGHT = {
  ink: "#26272c",
  muted: "#6b6a6e",
  card: "#ffffff",
  cardLine: "rgba(0,0,0,0.1)",
  accent: "#cf4526",
  area: "rgba(0,0,0,0.025)",
  areaLine: "rgba(0,0,0,0.18)",
};

/** `font` is the loaded one, which can lag behind the setting for a moment. */
export function lookOf(settings: Pick<Appearance, "fontSize" | "background">, font: Appearance["font"], day = today()): Look {
  const background = backgroundOf(settings.background);
  return {
    font: fontStack(font),
    noteSize: NOTE_SIZES[settings.fontSize],
    background,
    today: day,
    ...(isLightColor(background) ? ON_LIGHT : ON_DARK),
  };
}

const isHex = (color: Color): color is `#${string}` => color.startsWith("#");

/** On light canvases, plain paper would disappear. There it is white with a fine outline. */
export function paperOf(el: { color?: Color }, look: Look) {
  const color = el.color ?? "paper";
  const { fill, ink } = isHex(color) ? { fill: color, ink: isLightColor(color) ? "#26272c" : "#f4f3ef" } : PAPER[color];
  const light = look.ink === ON_LIGHT.ink;
  return {
    fill: light && color === "paper" ? "#ffffff" : fill,
    ink,
    line: light ? look.cardLine : undefined,
  };
}

export const lineColor = (color: Color | undefined, look: Look) =>
  !color || color === "paper" ? look.ink : isHex(color) ? color : LINES[color];

/** Links and audio. They look like the app until they get a colour. */
export function cardOf(el: { color?: Color }, look: Look) {
  if (!el.color || el.color === "paper") return { fill: look.card, ink: look.ink, muted: look.muted, line: look.cardLine, title: look.accent };
  const { fill, ink } = paperOf(el, look);
  return { fill, ink, muted: `${ink}b3`, line: look.cardLine, title: ink };
}

const alpha = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, "0");

/** How solid shapes and frames are unless the user changes it. */
export const FILL = { shape: 0.1, frame: 0.14 };
export const fillOf = (color: Color | undefined, fill: number, look: Look) => `${lineColor(color, look)}${alpha(fill)}`;

/** Frames get a hint of their colour, so that what is in them stays readable. */
export function frameOf(el: { color?: Color; fill?: number }, look: Look) {
  if (!el.color || el.color === "paper") {
    const fill = el.fill === undefined ? look.area : fillOf(undefined, el.fill, look);
    return { fill, line: look.areaLine, title: look.muted };
  }
  const line = lineColor(el.color, look);
  return { fill: fillOf(el.color, el.fill ?? FILL.frame, look), line: `${line}a6`, title: line };
}

/** Colour of a swatch for the given kind of item. */
export const swatchOf = (type: ColoredType, color: Color, look: Look) =>
  type === "link" || type === "audio" || type === "board" || type === "countdown" || type === "money" || type === "plan"
    ? cardOf({ color }, look).fill
    : type === "note" || type === "todo" || type === "table"
      ? isHex(color) ? color : PAPER[color].fill
      : lineColor(color, look);
