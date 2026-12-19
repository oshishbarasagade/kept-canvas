export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Rect = Point & Size;

/** Screen position = world position * zoom + (x, y). */
export type Viewport = { x: number; y: number; zoom: number };

type ElementBase = Rect & { id: string; canvasId: string; z: number };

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
};

export type MediaElement = ElementBase & {
  type: "image" | "video";
  assetId: string;
  /** Animated images are played by the browser instead of drawn on the canvas. */
  animated?: boolean;
};

export type CanvasElement = NoteElement | TextElement | MediaElement;

export type AssetKind = "image" | "video";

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

export type Settings = {
  workspaceName: string;
  wheelMode: WheelMode;
  currentCanvasId: string;
};

export const DEFAULT_SETTINGS: Settings = {
  workspaceName: "My Workspace",
  wheelMode: "pan",
  currentCanvasId: "",
};

/** Maps element ids to their new value, or to null when the element is removed. */
export type Changes = Record<string, CanvasElement | null>;

export const isMedia = (el: CanvasElement): el is MediaElement =>
  el.type === "image" || el.type === "video";
