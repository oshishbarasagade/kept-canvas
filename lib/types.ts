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
  /** From 0 to 1. Left out when nothing shows through. */
  opacity?: number;
  /** Items with the same group are selected and moved together. */
  group?: string;
  labels?: Label[];
};

export const NOTE_COLORS = ["paper", "sand", "rose", "sage", "sky", "graphite"] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];
/** One of the colours of the app, or any other one such as "#ff8800". */
export type Color = NoteColor | `#${string}`;
export const isColor = (v: unknown): v is Color =>
  NOTE_COLORS.includes(v as NoteColor) || (typeof v === "string" && /^#[\da-f]{6}$/i.test(v));

/** A tag below an item, by which it can be found. */
export type Label = { text: string; color: NoteColor };

/** Where a [[Name]] in a note leads to: a canvas, or one item on it. */
export type NoteLink = { name: string; canvasId: string; itemId?: string };

export type NoteElement = ElementBase & {
  type: "note";
  /** Can contain **bold**, "# " for headings, "- " for lists and [[links]]. */
  text: string;
  links?: NoteLink[];
  /** How much larger its text is than the usual one. Left out for 1. */
  size?: number;
  /** Left out for the standard paper colour. */
  color?: Color;
};

export const NOTE_SCALE = { min: 0.5, max: 20 };

export type TextElement = ElementBase & {
  type: "text";
  text: string;
  fontSize: number;
  /** The box hugs its text until the user sets a width. */
  autoWidth: boolean;
  color?: Color;
};

export type MediaElement = ElementBase & {
  type: "image" | "video";
  assetId: string;
  /** Animated images are played by the browser instead of drawn on the canvas. */
  animated?: boolean;
  /** The part of an image that shows, in shares of its size from 0 to 1. The file stays whole. */
  crop?: Rect;
  filter?: PhotoFilter;
};

export const PHOTO_FILTERS = ["vivid", "warm", "cool", "fade", "mono", "noir", "sepia"] as const;
export type PhotoFilter = (typeof PHOTO_FILTERS)[number];

/** An emoji as a sticker. `name` is what it is called in English, such as "red heart". */
export type EmojiElement = ElementBase & { type: "emoji"; emoji: string; name: string };
/** Counts the days until a day such as "2027-01-31". */
export type CountdownElement = ElementBase & { type: "countdown"; title: string; date: string; color?: Color };

export type MoneyKind = "in" | "out";
export type MoneyEntry = {
  id: string;
  kind: MoneyKind;
  /** In whole hundredths of the currency. */
  amount: number;
  category: string;
  note: string;
  /** Who paid, or who was paid. */
  client?: string;
  /** Income that has not arrived yet. It counts in no month. */
  unpaid?: true;
  /** The day it had while it was unpaid. */
  billed?: string;
  /** A day such as "2027-01-31". */
  day: string;
  /** Counts in every month from that day on, up to the month `until`, such as "2027-06". */
  monthly?: true;
  until?: string;
};
/** Income and expenses, month by month. */
export type MoneyElement = ElementBase & { type: "money"; title: string; currency: string; entries: MoneyEntry[]; clients?: string[]; color?: Color };

export const PLAN_ALERTS = ["done", "rest", "start", "evening", "long"] as const;
export type PlanAlert = (typeof PLAN_ALERTS)[number];
/** Something to work on every day. All lengths are in minutes. */
export type PlanHabit = {
  id: string;
  name: string;
  icon: string;
  /** Place in the list of colours. */
  hue: number;
  full: number;
  /** What is enough on a busy day. 0 if it can wait. */
  busy: number;
  /** When to start, such as "18:00". */
  at?: string;
  /** Days before this one are not counted. */
  since: string;
  /** From this day on it is no longer shown. What was done stays. */
  ended?: string;
  /** Lengths it had before, up to the day `until`, the oldest first. */
  was?: { until: string; full: number; busy: number }[];
};
export type PlanGoal = {
  id: string;
  name: string;
  /** Counted by hand, hours of a habit, income of a Money card in every month, or done once. */
  kind: "number" | "hours" | "money" | "once";
  /** In the unit of its kind: a number, hours, hundredths of a currency, or 1. */
  target: number;
  /** Where it stands and where it started, for those counted by hand. */
  value: number;
  start: number;
  since: string;
  until?: string;
  habit?: string;
  /** The Money card, and whose payments count. Without names, all income does. */
  card?: string;
  clients?: string[];
};
export type PlanDay = {
  /** Only kept if it differs from what the day of the week says. */
  busy?: boolean;
  done?: Record<string, number>;
  notes?: Record<string, string>;
};
/** Habits with hours for every day, and goals. */
export type PlanElement = ElementBase & {
  type: "plan";
  title: string;
  habits: PlanHabit[];
  goals: PlanGoal[];
  days: Record<string, PlanDay>;
  /** Days of the week that are busy ones, from 0 for Sunday. */
  light?: number[];
  /** When to say what is still open. */
  evening?: string;
  /** The messages that are turned off. */
  quiet?: PlanAlert[];
  color?: Color;
};

export type AudioElement = ElementBase & {
  type: "audio";
  assetId: string;
  name: string;
  /** Seconds, or 0 if the file does not say. */
  duration: number;
  color?: Color;
};

export const SHAPES = ["rect", "rounded", "ellipse"] as const;
export type ShapeKind = (typeof SHAPES)[number];
export type ShapeElement = ElementBase & { type: "shape"; kind: ShapeKind;
  color?: Color;
  /** Width of the outline. */
  stroke?: number;
  /** How solid the inside is, from 0 to 1. */
  fill?: number;
};

/** The box is the area between both ends. `startId` and `endId` are the items they stick to. */
export type ArrowElement = ElementBase & {
  type: "arrow";
  start: Point;
  end: Point;
  startId?: string;
  endId?: string;
  /** How far the middle is off the straight line, as a share of the length. */
  bend?: number;
  text?: string;
  /** A plain line has no head. */
  head: boolean;
  stroke?: number;
  color?: Color;
};

export type DrawElement = ElementBase & {
  type: "draw";
  /** x and y in turn, as fractions of the box, so that resizing never changes them. */
  points: number[];
  stroke: number;
  color?: Color;
};

export type FrameElement = ElementBase & {
  type: "frame";
  title: string;
  color?: Color;
  fill?: number;
  /** Keeps its contents in a column, one below the other. */
  stack?: true;
};
export const REPEATS = ["day", "weekdays", "week", "month"] as const;
/** How many minutes before its time a task reminds. */
export const REMINDERS = [0, 10, 60, 1440] as const;

export type TodoItem = {
  text: string;
  done: boolean;
  /** A day such as "2027-01-31". */
  due?: string;
  /** A time on that day such as "17:30". */
  time?: string;
  /** Ticking the task moves it to the next of these days instead. */
  repeat?: (typeof REPEATS)[number];
  /** The day of the month it is really meant for, such as 31, while `due` is in a shorter month. */
  monthDay?: number;
  remind?: (typeof REMINDERS)[number];
};
export type TodoElement = ElementBase & { type: "todo"; items: TodoItem[]; color?: Color };

/** A small table. All rows have the same number of cells, and the first one is the heading. */
export type TableElement = ElementBase & { type: "table"; cells: string[][]; color?: Color };
/** A card that opens another canvas. */
export type BoardElement = ElementBase & { type: "board"; target: string; color?: Color };

/** What a website says about itself. */
export type LinkPreview = {
  title: string;
  description: string;
  /** Small PNG as a data address. */
  icon?: string;
  /** Width of the picture divided by its height. */
  ratio?: number;
};
export type LinkElement = ElementBase & {
  type: "link";
  url: string;
  title: string;
  color?: Color;
  preview?: LinkPreview;
  /** The picture of the preview. */
  assetId?: string;
  caption?: string;
  /** The parts of the card the user turned off. Without a picture, the text always shows. */
  hidePicture?: true;
  hideInfo?: true;
};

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
  | TodoElement
  | TableElement
  | BoardElement
  | EmojiElement
  | CountdownElement
  | MoneyElement
  | PlanElement;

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
/**
 * Items without a place yet are stored like the ones of a canvas. That way backups, connected
 * folders and media work for them too. The app never opens this canvas, but shows it as a panel.
 */
export const UNSORTED_ID = "unsorted";
export const UNSORTED_CANVAS: CanvasInfo = { id: UNSORTED_ID, name: "Unsorted", createdAt: 8e15, viewport: START_VIEW };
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
  /** Whether new links ask their website for a title and a picture. */
  linkPreviews: boolean;
  currentCanvasId: string;
};

export const DEFAULT_SETTINGS: Settings = {
  workspaceName: "My Workspace",
  wheelMode: "pan",
  linkPreviews: true,
  ...DEFAULT_APPEARANCE,
  currentCanvasId: "",
};

/** Maps element ids to their new value, or to null when the element is removed. */
export type Changes = Record<string, CanvasElement | null>;

export const isMedia = (el: CanvasElement): el is MediaElement =>
  el.type === "image" || el.type === "video";

/** Items that are a file the user added. */
export const isFile = (el: CanvasElement): el is MediaElement | AudioElement => isMedia(el) || el.type === "audio";

/** Items that make sense on their own, without a canvas around them. */
export const canKeep = (el: CanvasElement) => isFile(el) || ["note", "text", "todo", "link", "table", "board", "emoji", "countdown", "money", "plan"].includes(el.type);

/** Items that need a stored file, which includes the pictures of links. */
export const hasAsset = (
  el: CanvasElement,
): el is MediaElement | AudioElement | (LinkElement & { assetId: string }) =>
  isFile(el) || (el.type === "link" && !!el.assetId);

/** An item deleted by the user, which can still be brought back. */
export type TrashRow = { id: string; deletedAt: number; element: CanvasElement };

export const COLORED = ["note", "text", "todo", "shape", "arrow", "draw", "frame", "link", "audio", "table", "board", "countdown", "money", "plan"] as const;
export type ColoredType = (typeof COLORED)[number];
export type ColoredElement = Extract<CanvasElement, { type: ColoredType }>;
export const isColored = (el: CanvasElement): el is ColoredElement => COLORED.includes(el.type as ColoredType);

/** Words by which an item can be found and copied. */
export function textOf(el: CanvasElement): string {
  if (el.type === "note" || el.type === "text") return el.text;
  if (el.type === "todo") return el.items.map((item) => item.text).join("\n");
  if (el.type === "frame" || el.type === "countdown") return el.title;
  if (el.type === "money") return [el.title || "Money", ...new Set([...(el.clients ?? []), ...el.entries.flatMap((e) => [e.category, e.note, e.client])])].filter(Boolean).join("\n");
  if (el.type === "plan") return [el.title || "My year", ...[...el.habits, ...el.goals].map((item) => item.name)].join("\n");
  if (el.type === "emoji") return `${el.emoji} ${el.name}`;
  if (el.type === "table") return el.cells.map((row) => row.join("\t")).join("\n");
  if (el.type === "arrow") return el.text ?? "";
  if (el.type === "link") return [el.title || el.preview?.title, el.caption, el.url].filter(Boolean).join(" ");
  return el.type === "audio" ? el.name : "";
}
