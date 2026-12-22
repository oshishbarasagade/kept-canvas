import { renderCanvas } from "../lib/export-image";
import { fit } from "../lib/measure";
import { useStore } from "../lib/store";
import { FONT_LIST } from "../lib/style";
import type { CanvasElement, CanvasInfo, Settings } from "../lib/types";

/** Runs inside the hidden browser. It draws with the code of the app, so pictures look the same. */

export type Picture = { data: string; mimeType: string; width: number; height: number };
export type Frame = Picture & { time: number };

/** Characters of base64. Claude Desktop refuses results of more than 1 MB. */
const BUDGET = 900_000;

function resized(source: CanvasImageSource, width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency, which would turn black.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function encode(canvas: HTMLCanvasElement, budget: number): Picture {
  for (let source = canvas; ; source = resized(source, source.width, source.height, Math.max(source.width, source.height) * 0.75)) {
    for (const quality of [0.88, 0.7]) {
      const data = source.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
      if (data && (data.length <= budget || source.width < 64)) {
        return { data, mimeType: "image/jpeg", width: source.width, height: source.height };
      }
    }
  }
}

async function load(url: string): Promise<{ blob: Blob }> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("The file can’t be read.");
  return { blob: await response.blob() };
}

async function canvas(elements: CanvasElement[], settings: Settings, maxSide: number, canvases: CanvasInfo[] = []): Promise<Picture> {
  const { family } = FONT_LIST[settings.font];
  const text = elements.map((el) => JSON.stringify(el)).join("").slice(0, 20_000);
  if (family) {
    await Promise.all([400, 500, 600].map((weight) => document.fonts.load(`${weight} 15px "${family}"`, text)));
  }
  useStore.setState({ canvases, settings, shownFont: settings.font });
  return encode(await renderCanvas(elements.map(fit), (id) => load(`asset/${id}`), maxSide), BUDGET);
}

async function image(id: string, maxSide: number): Promise<Picture> {
  const bitmap = await createImageBitmap((await load(`asset/${id}`)).blob);
  try {
    return encode(resized(bitmap, bitmap.width, bitmap.height, maxSide), BUDGET);
  } finally {
    bitmap.close();
  }
}

function until(video: HTMLVideoElement, event: string, start: () => void) {
  return new Promise<void>((resolve, reject) => {
    const done = (act: () => void) => {
      clearTimeout(timeout);
      video.removeEventListener(event, ok);
      video.removeEventListener("error", failed);
      act();
    };
    const ok = () => done(resolve);
    const failed = () => done(() => reject(new Error("The browser can’t play this video.")));
    const timeout = setTimeout(() => done(() => reject(new Error("The video took too long to load."))), 20_000);
    video.addEventListener(event, ok);
    video.addEventListener("error", failed);
    start();
  });
}

async function video(id: string, count: number, from: number, to: number | null) {
  const el = document.createElement("video");
  el.muted = true;
  el.preload = "auto";
  try {
    await until(el, "loadeddata", () => (el.src = `asset/${id}`));
    // Recordings made in a browser do not state their length until their end was visited.
    if (!Number.isFinite(el.duration)) await until(el, "seeked", () => (el.currentTime = 1e9));
    const duration = Number.isFinite(el.duration) ? el.duration : el.currentTime;
    const last = Math.max(0, duration - 0.05);
    const start = Math.min(from, last);
    const end = Math.max(start, Math.min(to ?? last, last));
    const total = end - start < 0.01 ? 1 : count;
    const frames: Frame[] = [];
    for (let i = 0; i < total; i++) {
      // One frame alone shows the middle, several cover everything from start to end.
      const time = total === 1 ? (start + end) / 2 : start + ((end - start) * i) / (total - 1);
      if (Math.abs(el.currentTime - time) > 0.001) await until(el, "seeked", () => (el.currentTime = time));
      const picture = encode(resized(el, el.videoWidth, el.videoHeight, total > 4 ? 768 : 1280), BUDGET / total);
      frames.push({ ...picture, time });
    }
    return { duration, frames };
  } finally {
    el.removeAttribute("src");
    el.load();
  }
}

const kept = { canvas, image, video };
export type PageApi = typeof kept;
Object.assign(window, { kept });
