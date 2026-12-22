import Konva from "konva";
import { db } from "./db";
import { boundsOf } from "./geometry";
import { FRAME_TITLE } from "./hit";
import { currentLook } from "./measure";
import { paint } from "./paint";
import { paperOf, RADIUS, TILE } from "./style";
import { type CanvasElement, isMedia, type MediaElement } from "./types";

const PADDING = 48;
const SCALE = 2;
/** Browsers refuse to create canvases much larger than this. */
const MAX_PIXELS = 48_000_000;
const MAX_SIDE = 12_000;

/** The frame on screen right now, or the first one if the video is not loaded. */
async function videoFrame(id: string, blob: Blob): Promise<{ source: HTMLVideoElement; done: () => void }> {
  const shown = document.querySelector<HTMLVideoElement>(`video[data-id="${CSS.escape(id)}"]`);
  if (shown && shown.readyState >= 2) return { source: shown, done: () => {} };
  const video = document.createElement("video");
  const url = URL.createObjectURL(blob);
  const done = () => {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  };
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("timeout")), 10_000);
      video.onloadeddata = () => {
        clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timeout);
        reject(new Error("decode"));
      };
      video.src = url;
      video.load();
    });
  } catch (error) {
    done();
    throw error;
  }
  return { source: video, done };
}

type LoadAsset = (id: string) => Promise<{ blob: Blob } | undefined>;

/** Picture of a media item at the size it is needed, so large originals do not pile up. */
async function picture(el: MediaElement, scale: number, load: LoadAsset): Promise<ImageBitmap> {
  const asset = await load(el.assetId);
  if (!asset) throw new Error("Missing asset");
  const size: ImageBitmapOptions = {
    resizeWidth: Math.max(1, Math.round(el.width * scale)),
    resizeHeight: Math.max(1, Math.round(el.height * scale)),
    resizeQuality: "high",
  };
  if (el.type === "image") return createImageBitmap(asset.blob, size);
  const { source, done } = await videoFrame(el.id, asset.blob);
  try {
    return await createImageBitmap(source, size);
  } finally {
    done();
  }
}

/** Draws items into a PNG. Videos and animations appear as a still frame. */
export async function renderImage(elements: CanvasElement[]): Promise<Blob> {
  const canvas = await renderCanvas(elements, (id) => db.assets.get(id));
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The image is too large for this browser."))),
      "image/png",
    ),
  );
}

export async function renderCanvas(
  elements: CanvasElement[],
  load: LoadAsset,
  maxSide = MAX_SIDE,
): Promise<HTMLCanvasElement> {
  const look = currentLook();
  // The title of a frame sits above its box.
  const content = boundsOf(
    elements.map((el) =>
      el.type === "frame" ? { ...el, y: el.y - FRAME_TITLE, height: el.height + FRAME_TITLE } : el,
    ),
  );
  if (!content) throw new Error("There is nothing to export yet.");
  const width = content.width + PADDING * 2;
  const height = content.height + PADDING * 2;
  const scale = Math.min(
    SCALE,
    maxSide / Math.max(width, height),
    Math.sqrt(MAX_PIXELS / (width * height)),
  );

  const stage = new Konva.Stage({ container: document.createElement("div"), width, height });
  const layer = new Konva.Layer({ listening: false, x: PADDING - content.x, y: PADDING - content.y });
  stage.add(layer);
  const bitmaps: ImageBitmap[] = [];
  try {
    const background = { x: content.x - PADDING, y: content.y - PADDING, width, height };
    layer.add(new Konva.Rect({ ...background, fill: look.background }));

    for (const el of [...elements].sort((a, b) => a.z - b.z)) {
      const box = { x: el.x, y: el.y, width: el.width, height: el.height };
      if (isMedia(el)) {
        try {
          const image = await picture(el, scale, load);
          bitmaps.push(image);
          layer.add(new Konva.Image({ ...box, image, cornerRadius: RADIUS }));
        } catch {
          layer.add(new Konva.Rect({ ...box, cornerRadius: RADIUS, fill: TILE }));
        }
      } else {
        if (el.type === "note" && !el.text) {
          // Without the hint that invites to write.
          layer.add(new Konva.Rect({ ...box, cornerRadius: RADIUS, fill: paperOf(el, look).fill }));
          continue;
        }
        for (const { kind, ...config } of paint(el, look)) {
          layer.add(new Konva[kind](config as never) as Konva.Shape);
        }
      }
    }
    layer.draw();
    return stage.toCanvas({ pixelRatio: scale });
  } finally {
    stage.destroy();
    for (const bitmap of bitmaps) bitmap.close();
  }
}
