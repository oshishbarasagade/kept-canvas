import Konva from "konva";
import { db } from "./db";
import { boundsOf } from "./geometry";
import { FONT, LINE_HEIGHT, NOTE } from "./measure";
import { COLORS, paperOf, RADIUS } from "./style";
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

/** Picture of a media item at the size it is needed, so large originals do not pile up. */
async function picture(el: MediaElement, scale: number): Promise<ImageBitmap> {
  const asset = await db.assets.get(el.assetId);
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
  const content = boundsOf(elements);
  if (!content) throw new Error("There is nothing to export yet.");
  const width = content.width + PADDING * 2;
  const height = content.height + PADDING * 2;
  const scale = Math.min(
    SCALE,
    MAX_SIDE / Math.max(width, height),
    Math.sqrt(MAX_PIXELS / (width * height)),
  );

  const stage = new Konva.Stage({ container: document.createElement("div"), width, height });
  const layer = new Konva.Layer({ listening: false, x: PADDING - content.x, y: PADDING - content.y });
  stage.add(layer);
  const bitmaps: ImageBitmap[] = [];
  try {
    const background = { x: content.x - PADDING, y: content.y - PADDING, width, height };
    layer.add(new Konva.Rect({ ...background, fill: COLORS.canvas }));
    const font = { fontFamily: FONT, lineHeight: LINE_HEIGHT };

    for (const el of [...elements].sort((a, b) => a.z - b.z)) {
      const box = { x: el.x, y: el.y, width: el.width, height: el.height };
      if (isMedia(el)) {
        try {
          const image = await picture(el, scale);
          bitmaps.push(image);
          layer.add(new Konva.Image({ ...box, image, cornerRadius: RADIUS }));
        } catch {
          layer.add(new Konva.Rect({ ...box, cornerRadius: RADIUS, fill: COLORS.tile }));
        }
      } else if (el.type === "note") {
        const paper = paperOf(el);
        layer.add(new Konva.Rect({ ...box, cornerRadius: RADIUS, fill: paper.fill }));
        layer.add(
          new Konva.Text({
            ...font,
            x: el.x + NOTE.padding,
            y: el.y + NOTE.padding,
            width: Math.max(el.width - NOTE.padding * 2, 1),
            text: el.text,
            fill: paper.ink,
            fontSize: NOTE.fontSize,
          }),
        );
      } else {
        const wrap = el.autoWidth ? "none" : "word";
        const text = { text: el.text, fill: COLORS.ink, fontSize: el.fontSize, wrap };
        layer.add(new Konva.Text({ ...font, ...text, x: el.x, y: el.y, width: el.width }));
      }
    }
    layer.draw();
    const canvas = stage.toCanvas({ pixelRatio: scale });
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("The image is too large for this browser."))),
        "image/png",
      ),
    );
  } finally {
    stage.destroy();
    for (const bitmap of bitmaps) bitmap.close();
  }
}
