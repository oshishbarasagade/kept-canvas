export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Rect = Point & Size;

/** Screen position = world position * zoom + (x, y). */
export type Viewport = { x: number; y: number; zoom: number };

type ElementBase = Rect & { id: string; z: number };

export type NoteElement = ElementBase & { type: "note"; text: string };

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

export type Settings = {
  workspaceName: string;
  canvasName: string;
  wheelMode: WheelMode;
  viewport: Viewport;
};

export const DEFAULT_SETTINGS: Settings = {
  workspaceName: "My Workspace",
  canvasName: "My Canvas",
  wheelMode: "pan",
  viewport: { x: 0, y: 0, zoom: 1 },
};

/** Maps element ids to their new value, or to null when the element is removed. */
export type Changes = Record<string, CanvasElement | null>;

export const isMedia = (el: CanvasElement): el is MediaElement =>
  el.type === "image" || el.type === "video";
