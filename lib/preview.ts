import { db } from "./db";
import { parsePreview } from "./backup";
import { fit, LINK } from "./measure";
import { amend, getState, toast, updateUnsorted } from "./store";
import { type Asset, type CanvasElement, type LinkPreview, UNSORTED_ID } from "./types";
import { hostOf } from "./url";
import { changeCanvas, saver } from "./workspace";

type Picture = { mime: string; data: string };
type Answer = { title?: string; description?: string; image?: Picture; icon?: Picture };

const PICTURE_WIDTH = 960;
const ICON_SIZE = 48;

const toBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Not drawn"))), type, 0.85),
  );

/** Draws what a website sent, so that only plain pixels are kept, at the size needed. */
async function redraw({ mime, data }: Picture, max: number, square: boolean) {
  const image = new Image();
  image.src = `data:${mime};base64,${data}`;
  await image.decode();
  const { naturalWidth: w, naturalHeight: h } = image;
  if (!w || !h) throw new Error("No size");
  const scale = square ? max / Math.max(w, h) : Math.min(1, max / w);
  const canvas = document.createElement("canvas");
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  canvas.width = square ? max : width;
  canvas.height = square ? max : height;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  if (square && isDarkSign(context, max)) {
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "#f4f3ef";
    context.beginPath();
    context.roundRect(0, 0, max, max, max / 4);
    context.fill();
  }
  return canvas;
}

/** Whether an icon is dark on nothing, so that it would vanish on a dark card. */
function isDarkSign(context: CanvasRenderingContext2D, size: number) {
  const { data } = context.getImageData(0, 0, size, size);
  let light = 0;
  let solid = 0;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]! / 255;
    solid += alpha;
    light += alpha * Math.max(data[i]!, data[i + 1]!, data[i + 2]!);
  }
  return solid < size * size * 0.9 && light < solid * 70;
}

const optional = <T>(work: Promise<T>) => work.catch(() => undefined);

async function ask(url: string): Promise<{ preview: LinkPreview; asset?: Asset } | null> {
  const response = await fetch("/api/preview", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!response.ok) return null;
  const answer = (await response.json()) as Answer;
  if (!answer.title && !answer.image) return null;
  const [picture, icon] = await Promise.all([
    answer.image && optional(redraw(answer.image, PICTURE_WIDTH, false)),
    answer.icon && optional(redraw(answer.icon, ICON_SIZE, true)),
  ]);
  const blob = picture && (await toBlob(picture, "image/webp"));
  const preview = parsePreview({
    title: answer.title,
    description: answer.description,
    icon: icon?.toDataURL("image/png"),
    ratio: picture && picture.width / picture.height,
  })!;
  if (!picture || !blob) return { preview };
  const { width, height } = picture;
  const id = crypto.randomUUID();
  return { preview, asset: { id, kind: "image", name: `${hostOf(url)} preview`, mime: blob.type, size: blob.size, width, height, blob } };
}

/** Fills a link with title, text and picture of its website. `asked`: the user is waiting for it. */
export async function loadPreview(id: string, asked = false) {
  const el = getState().elements[id] ?? getState().unsorted[id];
  if (el?.type !== "link" || !el.url.startsWith("http")) return;
  const { url, canvasId } = el;
  const failed = (reason: string) => void (asked && toast(reason));
  if (!navigator.onLine) return failed("You are offline, so there is no preview now.");
  const result = await ask(url).catch(() => null);
  if (!result) return failed(`${hostOf(url)} doesn’t offer a preview.`);
  const { preview, asset } = result;
  try {
    // Unused if the link is gone by now. Then it is removed at the next start.
    if (asset) await saver.track(() => db.assets.put(asset));
    // A drag would put back the link as it was when the drag began.
    while (getState().moving) await new Promise((resolve) => setTimeout(resolve, 150));
    const fill = (link: CanvasElement) => {
      if (link.type !== "link" || link.url !== url) return link;
      const width = Math.max(link.width, LINK.width);
      return fit({ ...link, width, preview, ...(asset && { assetId: asset.id }) });
    };
    if (canvasId === UNSORTED_ID) {
      const waiting = getState().unsorted[id];
      if (waiting) updateUnsorted({ [id]: fill(waiting) });
    } else if (getState().canvasId === canvasId) amend(id, fill);
    else await changeCanvas(canvasId, [], (current) => (current[id] ? [fill(current[id])] : []));
  } catch {
    failed("The preview couldn’t be saved.");
  }
}

const tried = new Set<string>();

/** Links from before there were previews, or from a time without internet, get theirs now. */
export async function loadMissingPreviews(canvasId: string) {
  if (!getState().settings.linkPreviews || !navigator.onLine) return;
  const { elements, unsorted } = getState();
  for (const el of [...Object.values(elements), ...Object.values(unsorted)]) {
    if (getState().canvasId !== canvasId) return;
    if (el.type !== "link" || el.preview || tried.has(el.id)) continue;
    tried.add(el.id);
    await loadPreview(el.id);
  }
}
