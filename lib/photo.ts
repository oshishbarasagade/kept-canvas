import { boxOf } from "./geometry";
import { commit, getState } from "./store";
import { type MediaElement, PHOTO_FILTERS, type PhotoFilter, type Rect, type Size } from "./types";

export type Edits = Pick<MediaElement, "crop" | "filter">;
export const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** Three rows for red, green and blue: how much of each goes in, and what is added (of 255). */
type Matrix = readonly number[];
const RED = 0.2126;
const GREEN = 0.7152;
const BLUE = 0.0722;

/** Changes the strength of the colours (0 is grey), and then the contrast and brightness. */
function tune(colour: number, contrast = 1, light = 0): Matrix {
  const rest = 1 - colour;
  const row = (own: number) => [RED, GREEN, BLUE].map((share, i) => (share * rest + (i === own ? colour : 0)) * contrast);
  const add = 128 * (1 - contrast) + light;
  return [...row(0), add, ...row(1), add, ...row(2), add];
}

const MATRICES: Record<PhotoFilter, Matrix> = {
  vivid: tune(1.4, 1.1),
  warm: [1.08, 0.04, 0, 8, 0.02, 1.01, 0, 2, 0, 0, 0.84, 0],
  cool: [0.88, 0, 0, 0, 0, 1, 0.02, 2, 0, 0.04, 1.1, 8],
  fade: tune(0.72, 0.8, 18),
  mono: tune(0),
  noir: tune(0, 1.45, -12),
  sepia: [0.393, 0.769, 0.189, -6, 0.349, 0.686, 0.168, -6, 0.272, 0.534, 0.131, -6],
};
export const FILTER_NAMES: [PhotoFilter | undefined, string][] = [
  [undefined, "Original"],
  ...PHOTO_FILTERS.map((name): [PhotoFilter, string] => [name, name.charAt(0).toUpperCase() + name.slice(1)]),
];

/** Recolours pixels. Done by hand because not every browser can filter while drawing. */
export function recolour(data: Uint8ClampedArray, filter: PhotoFilter) {
  const [a, b, c, d, e, f, g, h, i, j, k, l] = MATRICES[filter] as unknown as Record<number, number> & number[];
  for (let n = 0; n < data.length; n += 4) {
    const red = data[n]!;
    const green = data[n + 1]!;
    const blue = data[n + 2]!;
    data[n] = red * a! + green * b! + blue * c! + d!;
    data[n + 1] = red * e! + green * f! + blue * g! + h!;
    data[n + 2] = red * i! + green * j! + blue * k! + l!;
  }
}

/** The part of a picture that shows, in pixels. */
export const cropOf = ({ width, height }: Size, crop: Rect = WHOLE): Rect => ({
  x: crop.x * width,
  y: crop.y * height,
  width: Math.max(1, crop.width * width),
  height: Math.max(1, crop.height * height),
});

/** Draws a picture with its edits, at most `size` large. */
export function drawPhoto(source: ImageBitmap, { crop, filter }: Edits, size: Partial<Size> = {}): HTMLCanvasElement {
  const part = cropOf(source, crop);
  const scale = Math.min(1, (size.width ?? Infinity) / part.width, (size.height ?? Infinity) / part.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(part.width * scale));
  canvas.height = Math.max(1, Math.round(part.height * scale));
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, part.x, part.y, part.width, part.height, 0, 0, canvas.width, canvas.height);
  if (filter) {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    recolour(pixels.data, filter);
    context.putImageData(pixels, 0, 0);
  }
  return canvas;
}

export const toBlob = (canvas: HTMLCanvasElement, type = "image/png", quality = 0.92) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The image is too large for this browser."))), type, quality),
  );

/** An image file as it looks on the canvas. */
export async function editedFile(blob: Blob, edits: Edits, type = blob.type): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  try {
    return await toBlob(drawPhoto(bitmap, edits), type);
  } finally {
    bitmap.close();
  }
}

/** Keeps what shows of the picture in its place while the edges move. */
export function editPhoto(id: string, { crop, filter }: Edits) {
  const el = getState().elements[id];
  if (el?.type !== "image" || el.locked) return;
  const { crop: before = WHOLE, filter: _, ...rest } = el;
  const next = crop ?? WHOLE;
  const full = { width: el.width / before.width, height: el.height / before.height };
  const whole = next.width > 0.999 && next.height > 0.999;
  commit({
    [id]: {
      ...rest,
      x: el.x + (next.x - before.x) * full.width,
      y: el.y + (next.y - before.y) * full.height,
      width: full.width * next.width,
      height: full.height * next.height,
      ...(!whole && { crop: boxOf(next) }),
      ...(filter && { filter }),
    },
  });
}

/** The largest part with this shape (width divided by height, both in shares), around the middle of `crop`. */
export function shapeCrop(crop: Rect, ratio: number): Rect {
  const width = Math.min(1, ratio);
  const height = width / ratio;
  const place = (start: number, length: number, size: number) => Math.min(1 - size, Math.max(0, start + length / 2 - size / 2));
  return { x: place(crop.x, crop.width, width), y: place(crop.y, crop.height, height), width, height };
}

const LEAST = 0.06;

/** Moves the edges named in `handle` ("nw", "e" and so on), or everything for "move". */
export function dragCrop(start: Rect, handle: string, dx: number, dy: number, ratio: number | null): Rect {
  const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
  if (handle === "move") {
    return { ...start, x: clamp(start.x + dx, 0, 1 - start.width), y: clamp(start.y + dy, 0, 1 - start.height) };
  }
  const west = handle.includes("w");
  const north = handle.includes("n");
  const right = start.x + start.width;
  const bottom = start.y + start.height;
  const roomX = west ? right : 1 - start.x;
  const roomY = north ? bottom : 1 - start.y;
  let width = west || handle.includes("e") ? clamp(start.width + (west ? -dx : dx), LEAST, roomX) : start.width;
  let height = north || handle.includes("s") ? clamp(start.height + (north ? -dy : dy), LEAST, roomY) : start.height;
  if (ratio) {
    width = Math.min(Math.max(width, height * ratio), roomX, roomY * ratio);
    height = width / ratio;
  }
  return { x: west ? right - width : start.x, y: north ? bottom - height : start.y, width, height };
}
