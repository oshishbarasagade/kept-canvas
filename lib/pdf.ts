import type * as Pdf from "pdfjs-dist";
import { FRAME_TITLE } from "./hit";
import { MediaError, readMedia } from "./media";
import { toBlob } from "./photo";
import { dismissToast, getState, select, toast } from "./store";
import type { CanvasElement, FrameElement, MediaElement, Point } from "./types";
import { changeCanvas } from "./workspace";

const MOST_PAGES = 40;
/** Longest side of a page in pixels, so that it can still be read when zoomed in. */
const DETAIL = 1900;
const PAGE = 380;
const GAP = 20;
const PADDING = 24;

let reader: Promise<typeof Pdf> | null = null;

/** The reader is large, so it is not part of the app but loaded when the first PDF is opened. */
function loadReader() {
  const path = "/pdf/pdf.min.mjs";
  reader ??= (import(/* webpackIgnore: true */ /* turbopackIgnore: true */ path) as Promise<typeof Pdf>).then((pdf) => {
    pdf.GlobalWorkerOptions.workerSrc = "/pdf/pdf.worker.min.mjs";
    return pdf;
  });
  reader.catch(() => (reader = null));
  return reader;
}

/** Turns the pages into images, one after the other. */
export async function readPdf(file: File, onPage?: (page: number, of: number) => void): Promise<{ pages: File[]; total: number }> {
  const name = file.name.replace(/\.pdf$/i, "") || "PDF";
  const pdf = await loadReader().catch(() => {
    throw new MediaError("PDFs can’t be opened right now. The first time, this needs an internet connection.");
  });
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: "/pdf/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdf/standard_fonts/",
    wasmUrl: "/pdf/wasm/",
    iccUrl: "/pdf/iccs/",
  });
  try {
    const doc = await task.promise;
    const count = Math.min(doc.numPages, MOST_PAGES);
    const pages: File[] = [];
    for (let n = 1; n <= count; n++) {
      onPage?.(n, count);
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: DETAIL / Math.max(size.width, size.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      // Browsers that can't write WebP make a PNG of it.
      const blob = await toBlob(canvas, "image/webp", 0.92);
      const extension = blob.type === "image/webp" ? "webp" : "png";
      pages.push(new File([blob], `${name} – page ${n}.${extension}`, { type: blob.type }));
      page.cleanup();
      canvas.width = canvas.height = 0;
    }
    return { pages, total: doc.numPages };
  } catch (error) {
    const locked = (error as Error).name === "PasswordException";
    throw new MediaError(
      locked ? `“${file.name}” is protected with a password, so it can’t be opened.` : `“${file.name}” is damaged and can’t be opened.`,
    );
  } finally {
    await task.destroy();
  }
}

/** Reads a PDF and says how far it is. */
export async function pagesOf(file: File): Promise<File[]> {
  let shown = 0;
  const say = (text: string) => {
    const before = shown;
    shown = toast(text, undefined, { duration: 600_000 });
    dismissToast(before);
  };
  say(`Opening “${file.name}”…`);
  try {
    const { pages, total } = await readPdf(file, (page, of) => of > 3 && say(`Opening “${file.name}”, page ${page} of ${of}…`));
    if (total > pages.length) toast(`Only the first ${pages.length} of ${total} pages were added.`, undefined, { duration: 12_000 });
    return pages;
  } finally {
    dismissToast(shown);
  }
}

/** Puts the pages side by side into a frame with the name of the file. `center` is on the canvas. */
export async function addPdf(file: File, center: Point) {
  const { canvasId } = getState();
  const media = [];
  for (const page of await pagesOf(file)) media.push((await readMedia(page)).asset);
  const columns = Math.min(4, Math.ceil(Math.sqrt(media.length)));
  const pages: Omit<MediaElement, "z">[] = [];
  let y = PADDING;
  for (let start = 0; start < media.length; start += columns) {
    const row = media.slice(start, start + columns).map((asset, i) => {
      const scale = PAGE / asset.width;
      const place = { x: PADDING + i * (PAGE + GAP), y, width: PAGE, height: asset.height * scale };
      return { id: crypto.randomUUID(), canvasId, type: "image" as const, assetId: asset.id, ...place };
    });
    pages.push(...row);
    y += Math.max(...row.map((el) => el.height)) + GAP;
  }
  const width = PADDING * 2 + Math.min(columns, media.length) * (PAGE + GAP) - GAP;
  const height = y - GAP + PADDING;
  const origin = { x: center.x - width / 2, y: center.y - (height - FRAME_TITLE) / 2 };
  const frame: Omit<FrameElement, "z"> = {
    id: crypto.randomUUID(), canvasId, type: "frame", title: file.name.replace(/\.pdf$/i, "").slice(0, 200), ...origin, width, height,
  };
  const stored = await changeCanvas(canvasId, media, (current): CanvasElement[] => {
    const top = Object.values(current).reduce((max, el) => Math.max(max, el.z), 0);
    return [
      { ...frame, z: top + 1 },
      ...pages.map((el, i) => ({ ...el, x: el.x + origin.x, y: el.y + origin.y, z: top + 2 + i })),
    ];
  });
  if (!stored) throw new MediaError(`“${file.name}” couldn’t be saved.`);
  if (getState().canvasId === canvasId) select([frame.id]);
}
