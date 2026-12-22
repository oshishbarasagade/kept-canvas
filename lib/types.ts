export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Rect = Point & Size;

/** Screen position = world position * zoom + (x, y). */
export type Viewport = { x: number; y: number; zoom: number };

type ElementBase = Rect & {
  id: string;
  canvasId: string;
  z: number;
  /** Can't be moved, changed or deleted until it is unlocked. */
  locked?: true;
};

export const NOTE_COLORS = ["paper", "sand", "rose", "sage", "sky", "graphite"] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export type NoteElement = ElementBase & {
  type: "note";
  text: string;
  /** Left out for the standard paper colour. */
  color?: NoteColor;
};

export type TextElement = ElementBase & {
  type: "text";
  text: string;
  fontSize: number;
  /** The box hugs its text until the user sets a width. */
  autoWidth: boolean;
  color?: NoteColor;
};

export type MediaElement = ElementBase & {
  type: "image" | "video";
  assetId: string;
  /** Animated images are played by the browser instead of drawn on the canvas. */
  animated?: boolean;
};

export type AudioElement = ElementBase & {
  type: "audio";
  assetId: string;
  name: string;
  /** Seconds, or 0 if the file does not say. */
  duration: number;
};

export const SHAPES = ["rect", "rounded", "ellipse"] as const;
export type ShapeKind = (typeof SHAPES)[number];
export type ShapeElement = ElementBase & { type: "shape"; kind: ShapeKind; color?: NoteColor };

/** The box is the area between both ends. `startId` and `endId` are the items they stick to. */
export type ArrowElement = ElementBase & {
  type: "arrow";
  start: Point;
  end: Point;
  startId?: string;
  endId?: string;
  /** A plain line has no head. */
  head: boolean;
  color?: NoteColor;
};

export type DrawElement = ElementBase & {
  type: "draw";
  /** x and y in turn, as fractions of the box, so that resizing never changes them. */
  points: number[];
  stroke: number;
  color?: NoteColor;
};

export type FrameElement = ElementBase & { type: "frame"; title: string; color?: NoteColor };
export type TodoItem = { text: string; done: boolean };
export type TodoElement = ElementBase & { type: "todo"; items: TodoItem[]; color?: NoteColor };

export type LinkElement = ElementBase & { type: "link"; url: string; title: string };

export type CanvasElement =
  | NoteElement
  | TextElement
  | MediaElement
  | AudioElement
  | ShapeElement
  | ArrowElement
  | DrawElement
  | FrameElement
  | LinkElement
  | TodoElement;

export type AssetKind = "image" | "video" | "audio";

export type AssetMeta = Size & {
  id: string;
  kind: AssetKind;
  name: string;
  mime: string;
  size: number;
};

export type Asset = AssetMeta & { blob: Blob };

export type WheelMode = "pan" | "zoom";

/** One canvas of the workspace, with the place the user last looked at. */
export type CanvasInfo = { id: string; name: string; createdAt: number; viewport: Viewport };

export const DEFAULT_CANVAS_NAME = "My Canvas";
export const START_VIEW: Viewport = { x: 0, y: 0, zoom: 1 };
/** Id given to the only canvas of workspaces and backups from before there were several. */
export const FIRST_CANVAS_ID = "main";

export const FONTS = ["inter", "geist", "dm-sans", "roboto", "jakarta", "system"] as const;
export const FONT_SIZES = ["small", "medium", "large"] as const;
export const THEMES = ["dark", "light", "system"] as const;
export const DENSITIES = ["compact", "comfortable"] as const;

export type Appearance = {
  font: (typeof FONTS)[number];
  fontSize: (typeof FONT_SIZES)[number];
  theme: (typeof THEMES)[number];
  /** "dark", "light" or a colour such as "#334455". */
  background: string;
  grid: boolean;
  density: (typeof DENSITIES)[number];
};

export const DEFAULT_APPEARANCE: Appearance = {
  font: "inter",
  fontSize: "medium",
  theme: "dark",
  background: "dark",
  grid: false,
  density: "comfortable",
};

export type Settings = Appearance & {
  workspaceName: string;
  wheelMode: WheelMode;
  currentCanvasId: string;
};

export const DEFAULT_SETTINGS: Settings = {
  workspaceName: "My Workspace",
  wheelMode: "pan",
  ...DEFAULT_APPEARANCE,
  currentCanvasId: "",
};

/** Maps element ids to their new value, or to null when the element is removed. */
export type Changes = Record<string, CanvasElement | null>;

export const isMedia = (el: CanvasElement): el is MediaElement =>
  el.type === "image" || el.type === "video";

/** Items that show a stored file. */
export const hasAsset = (el: CanvasElement): el is MediaElement | AudioElement =>
  isMedia(el) || el.type === "audio";

export const COLORED = ["note", "text", "todo", "shape", "arrow", "draw", "frame"] as const;
export type ColoredType = (typeof COLORED)[number];
export type ColoredElement = Extract<CanvasElement, { type: ColoredType }>;
export const isColored = (el: CanvasElement): el is ColoredElement => COLORED.includes(el.type as ColoredType);

/** Words by which an item can be found and copied. */
export function textOf(el: CanvasElement): string {
  if (el.type === "note" || el.type === "text") return el.text;
  if (el.type === "todo") return el.items.map((item) => item.text).join("\n");
  if (el.type === "frame") return el.title;
  if (el.type === "link") return el.title ? `${el.title} ${el.url}` : el.url;
  return el.type === "audio" ? el.name : "";
}
