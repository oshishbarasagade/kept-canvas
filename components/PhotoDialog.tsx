import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { db } from "@/lib/db";
import { dragCrop, drawPhoto, editPhoto, FILTER_NAMES, shapeCrop, WHOLE } from "@/lib/photo";
import { getState, toast, useStore } from "@/lib/store";
import type { PhotoFilter, Rect } from "@/lib/types";
import { Dialog } from "./Dialog";

/** Width divided by height. "Free" has none. */
const SHAPES: [string, number | null | "same"][] = [["Free", null], ["Original", "same"], ["1:1", 1], ["4:5", 4 / 5], ["3:2", 3 / 2], ["16:9", 16 / 9]];
const CORNERS: Record<string, string> = {
  nw: "-top-[3px] -left-[3px] border-t-[3px] border-l-[3px] cursor-nwse-resize",
  ne: "-top-[3px] -right-[3px] border-t-[3px] border-r-[3px] cursor-nesw-resize",
  sw: "-bottom-[3px] -left-[3px] border-b-[3px] border-l-[3px] cursor-nesw-resize",
  se: "-bottom-[3px] -right-[3px] border-b-[3px] border-r-[3px] cursor-nwse-resize",
};
const EDGES: Record<string, string> = {
  n: "inset-x-6 -top-2 h-4 cursor-ns-resize",
  s: "inset-x-6 -bottom-2 h-4 cursor-ns-resize",
  w: "inset-y-6 -left-2 w-4 cursor-ew-resize",
  e: "inset-y-6 -right-2 w-4 cursor-ew-resize",
};
const PREVIEW = 1100;
const THUMB = 112;

/** Copies one canvas onto the one in the page. */
function Drawing({ source, className }: { source: HTMLCanvasElement; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext("2d")!.drawImage(source, 0, 0);
  }, [source]);
  return <canvas ref={ref} aria-hidden className={className} />;
}

/** Crops an image on the canvas and gives it a look. The file itself stays as it is. */
export function PhotoDialog({ id }: { id: string }) {
  const [el] = useState(() => getState().elements[id]);
  const image = el?.type === "image" ? el : null;
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [crop, setCrop] = useState<Rect>(image?.crop ?? WHOLE);
  const [filter, setFilter] = useState<PhotoFilter | undefined>(image?.filter);
  const [shape, setShape] = useState("Free");
  const [looks, setLooks] = useState<{ large: HTMLCanvasElement; small: HTMLCanvasElement[] } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ handle: string; x: number; y: number; crop: Rect } | null>(null);
  const close = () => useStore.setState({ photoId: null });
  const assetId = image?.assetId;

  useEffect(() => {
    let cancelled = false;
    let opened: ImageBitmap | null = null;
    async function load() {
      const asset = assetId && (await db.assets.get(assetId));
      if (!asset) throw new Error("Missing asset");
      opened = await createImageBitmap(asset.blob);
      if (cancelled) opened.close();
      else setBitmap(opened);
    }
    load().catch(() => {
      if (cancelled) return;
      toast("This image can’t be opened.");
      close();
    });
    return () => {
      cancelled = true;
      opened?.close();
    };
  }, [assetId]);

  useEffect(() => {
    if (!bitmap?.width) return;
    const size = { width: PREVIEW, height: PREVIEW };
    const thumb = { width: THUMB, height: THUMB };
    setLooks((old) => ({
      large: drawPhoto(bitmap, { filter }, size),
      small: old?.small ?? FILTER_NAMES.map(([name]) => drawPhoto(bitmap, { filter: name }, thumb)),
    }));
  }, [bitmap, filter]);

  // Of the shares of the image, not of its pixels.
  const ratioOf = (name: string) => {
    const ratio = SHAPES.find(([label]) => label === name)![1];
    if (!bitmap || !ratio) return null;
    return ratio === "same" ? 1 : (ratio * bitmap.height) / bitmap.width;
  };

  const start = (handle: string) => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { handle, x: event.clientX, y: event.clientY, crop };
  };
  function move(event: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const box = area.current!.getBoundingClientRect();
    setCrop(dragCrop(d.crop, d.handle, (event.clientX - d.x) / box.width, (event.clientY - d.y) / box.height, ratioOf(shape)));
  }
  const stop = () => {
    drag.current = null;
  };
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step) return;
    event.preventDefault();
    setCrop(dragCrop(crop, event.shiftKey ? "se" : "move", step[0]! * 0.02, step[1]! * 0.02, ratioOf(shape)));
  }

  function save() {
    close();
    editPhoto(id, { crop, filter });
  }

  const changed = filter !== undefined || crop.width < 0.999 || crop.height < 0.999;
  const chip =
    "h-8 shrink-0 rounded-full px-3 whitespace-nowrap ring-1 ring-tint/[0.1] ring-inset transition-colors hover:bg-hover aria-pressed:bg-ink aria-pressed:font-medium aria-pressed:text-on-ink aria-pressed:ring-0";

  return (
    <Dialog label="Crop and filters" onClose={close} className="m-auto w-[720px] overflow-hidden">
      <div className="flex max-h-[calc(100dvh-32px)] flex-col">
        <div className="grid min-h-[200px] flex-1 place-items-center overflow-hidden bg-well p-6">
          {bitmap && looks && (
            <div
              ref={area}
              className="relative touch-none"
              style={{
                aspectRatio: `${bitmap.width} / ${bitmap.height}`,
                width: `min(100%, calc((100dvh - 330px) * ${bitmap.width / bitmap.height}), ${(480 * bitmap.width) / bitmap.height}px)`,
              }}
            >
              <Drawing source={looks.large} className="size-full rounded-[2px]" />
              <div className="absolute inset-0 overflow-hidden rounded-[2px]">
                <div
                  className="absolute shadow-[0_0_0_9999px_rgb(0_0_0/0.55)]"
                  style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.width * 100}%`, height: `${crop.height * 100}%` }}
                />
              </div>
              <div
                data-testid="crop"
                data-focus
                tabIndex={0}
                role="group"
                aria-label="Part of the image that shows. Arrow keys move it, with Shift they resize it."
                onKeyDown={onKeyDown}
                onPointerDown={start("move")}
                onPointerMove={move}
                onPointerUp={stop}
                onPointerCancel={stop}
                className="absolute cursor-move ring-1 ring-white/80 outline-offset-4"
                style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.width * 100}%`, height: `${crop.height * 100}%` }}
              >
                {[1, 2].map((n) => (
                  <span key={`x${n}`} aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-white/25" style={{ left: `${(n * 100) / 3}%` }} />
                ))}
                {[1, 2].map((n) => (
                  <span key={`y${n}`} aria-hidden className="pointer-events-none absolute inset-x-0 h-px bg-white/25" style={{ top: `${(n * 100) / 3}%` }} />
                ))}
                {shape === "Free" &&
                  Object.entries(EDGES).map(([handle, place]) => <span key={handle} onPointerDown={start(handle)} className={`absolute ${place}`} />)}
                {Object.entries(CORNERS).map(([handle, place]) => (
                  <span
                    key={handle}
                    data-testid={`crop-${handle}`}
                    onPointerDown={start(handle)}
                    className={`absolute size-5 border-white before:absolute before:-inset-2 ${place}`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="shrink-0 p-4">
          <div role="group" aria-label="Shape" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5">
            {SHAPES.map(([name]) => (
              <button
                key={name}
                type="button"
                aria-pressed={shape === name}
                onClick={() => {
                  setShape(name);
                  const ratio = ratioOf(name);
                  if (ratio) setCrop(shapeCrop(crop, ratio));
                }}
                className={chip}
              >
                {name}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Filters" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 py-1">
            {FILTER_NAMES.map(([name, label], i) => (
              <button
                key={label}
                type="button"
                aria-label={name ? label : "No filter"}
                aria-pressed={filter === name}
                onClick={() => setFilter(name)}
                className="group w-[62px] shrink-0 text-[calc(11px*var(--text))] text-muted aria-pressed:text-ink"
              >
                <span className="block h-[52px] overflow-hidden rounded-[9px] bg-well group-aria-pressed:outline-2 group-aria-pressed:outline-offset-2 group-aria-pressed:outline-ink">
                  {looks && <Drawing source={looks.small[i]!} className="size-full object-cover" />}
                </span>
                <span className="mt-1.5 block truncate">{label}</span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              disabled={!changed}
              onClick={() => {
                setCrop(WHOLE);
                setFilter(undefined);
                setShape("Free");
              }}
              className="-ml-2.5 h-9 rounded-[9px] px-2.5 text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-35"
            >
              Reset
            </button>
            <span className="flex-1" />
            <button type="button" onClick={close} className="h-9 rounded-[9px] px-3 font-medium text-muted transition-colors hover:bg-hover hover:text-ink">
              Cancel
            </button>
            <button
              type="button"
              disabled={!bitmap}
              onClick={save}
              className="h-9 rounded-[10px] bg-ink px-5 font-medium text-on-ink transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
