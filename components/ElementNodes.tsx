import { type ComponentType, memo, useEffect, useState } from "react";
import { Ellipse, Image as KonvaImage, Line, Path, Rect, Text } from "react-konva";
import { db } from "@/lib/db";
import { hasPictures, loadPicture } from "@/lib/emoji";
import { intersects, visibleWorld } from "@/lib/geometry";
import { cover, iconPlace, linkPicture, paint, paintLabels, paintOver, type Shape } from "@/lib/paint";
import { cropOf, drawPhoto } from "@/lib/photo";
import { withRun } from "@/lib/plan-run";
import { nameOfCanvas, useStore } from "@/lib/store";
import { fontStack, RADIUS, TILE, TILE_TEXT } from "@/lib/style";
import { type CanvasElement, type EmojiElement, isMedia, type LinkElement, type MediaElement, type PhotoFilter, type PlanElement } from "@/lib/types";
import { useLook } from "./useLook";
import { useRunning } from "./useRunning";

/** Larger images are drawn from a copy of this size until they are shown bigger. */
const PREVIEW_SIZE = 2048;

/** Media that plays in the page below the canvas instead of being drawn on it. */
export const isLive = (el: CanvasElement): el is MediaElement =>
  el.type === "video" || (el.type === "image" && !!el.animated);

let cachedFor: unknown;
let cachedIds: string[] = [];

/** Ids from bottom to top. The array is only replaced when the order changes. */
function orderedIds(elements: Record<string, CanvasElement>): string[] {
  if (cachedFor !== elements) {
    cachedFor = elements;
    const ids = Object.values(elements)
      .sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1))
      .map((el) => el.id);
    if (ids.length !== cachedIds.length || ids.some((id, i) => id !== cachedIds[i])) {
      cachedIds = ids;
    }
  }
  return cachedIds;
}

/** True while the element is on screen or within half a screen of it. */
export const useIsNear = (id: string) =>
  useStore((s) => {
    const el = s.elements[id];
    return !!el && intersects(el, visibleWorld(s.viewport, s.screen, 0.5));
  });

export function ElementNodes() {
  const ids = useStore((s) => orderedIds(s.elements));
  return ids.map((id) => <ElementNode key={id} id={id} />);
}

const ElementNode = memo(function ElementNode({ id }: { id: string }) {
  const el = useStore((s) => s.elements[id]);
  const near = useIsNear(id);
  const editing = useStore((s) => s.editingId === id);
  if (!el || !near) return null;
  if (el.type === "plan") return <Plan el={el} />;
  return (
    <>
      {el.type === "emoji" && hasPictures ? <Sticker el={el} /> : !isMedia(el) ? <Painted el={el} editing={editing} /> : isLive(el) ? <Opening el={el} /> : <ImageNode el={el} />}
      {el.labels && <Labels el={el} />}
    </>
  );
});

const Labels = ({ el }: { el: CanvasElement }) => <Shapes list={paintLabels(el, useLook())} />;

/**
 * Cuts a hole into the canvas through which the playing element below it is visible.
 * Whatever is stacked higher is drawn afterwards and covers the hole, as it should.
 */
const Opening = ({ el }: { el: MediaElement }) => (
  <>
    <Rect
      x={el.x}
      y={el.y}
      width={el.width}
      height={el.height}
      cornerRadius={RADIUS}
      fill="#000"
      globalCompositeOperation="destination-out"
    />
    <Edge el={el} />
  </>
);

/** Hairline that keeps dark media from melting into the background. */
const Edge = ({ el }: { el: CanvasElement }) => (
  <Rect
    x={el.x}
    y={el.y}
    width={el.width}
    height={el.height}
    cornerRadius={RADIUS}
    stroke="rgba(128,128,128,0.16)"
    strokeWidth={1}
    strokeScaleEnabled={false}
  />
);

/** Shows the time of the clock too while it runs. */
function Plan({ el }: { el: PlanElement }) {
  const { run, now } = useRunning(20_000);
  const look = useLook();
  return (
    <>
      <Shapes list={paint(withRun(el, run, now), look)} />
      {el.labels && <Labels el={el} />}
    </>
  );
}

const KINDS = { Rect, Text, Line, Ellipse, Path } as const;

/** Draws an item from its shapes. While its text is being edited, the text field shows it. */
function Painted({ el, editing }: { el: CanvasElement; editing: boolean }) {
  const look = useLook();
  const audio = useStore((s) => (s.audio?.id === el.id ? s.audio : undefined));
  // Cards of canvases are drawn again when their canvas gets another name.
  useStore(() => el.type === "board" && nameOfCanvas(el.target));
  // And tasks when their time has come.
  useStore((s) => el.type === "todo" && el.items.some((item) => item.time) && s.clock);
  const shapes = paint(editing && el.type === "arrow" ? { ...el, text: "" } : el, look, audio);
  const shown = !editing || el.type === "arrow" ? shapes : el.type === "text"
      ? []
      : el.type === "todo" || el.type === "table"
        ? shapes.filter((shape) => shape.kind !== "Text")
        : shapes.slice(0, 1);
  if (el.type !== "link") return <Shapes list={shown} />;
  return (
    <>
      <Shapes list={shown} />
      {el.assetId && <LinkPicture el={el} assetId={el.assetId} />}
      {el.preview?.icon && <LinkIcon el={el} src={el.preview.icon} />}
      <Shapes list={paintOver(el)} />
    </>
  );
}

const Shapes = ({ list }: { list: Shape[] }) =>
  list.map(({ kind, ...props }, i) => {
    const Kind = KINDS[kind] as ComponentType<typeof props>;
    return <Kind key={i} {...props} />;
  });

/** The picture of an emoji. If it can't be loaded, the font of the system has one too. */
function Sticker({ el }: { el: EmojiElement }) {
  const [image, setImage] = useState<HTMLImageElement | null>();
  const look = useLook();
  useEffect(() => {
    let current = true;
    void loadPicture(el.emoji).then((picture) => current && setImage(picture));
    return () => {
      current = false;
    };
  }, [el.emoji]);
  if (image === undefined) return null;
  if (!image) return <Shapes list={paint(el, look)} />;
  return <KonvaImage image={image} x={el.x} y={el.y} width={el.width} height={el.height} opacity={el.opacity ?? 1} />;
}

function LinkPicture({ el, assetId }: { el: LinkElement; assetId: string }) {
  const { image } = useBitmap(assetId, false);
  const box = linkPicture(el);
  if (!box) return null;
  return image ? <KonvaImage image={image} crop={cover(image, box)} {...box} /> : <Rect {...box} fill={TILE} />;
}

function LinkIcon({ el, src }: { el: LinkElement; src: string }) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    const next = new Image();
    next.src = src;
    next.decode().then(() => setImage(next), () => {});
  }, [src]);
  const place = iconPlace(el);
  return image && place && <KonvaImage image={image} {...place} />;
}

function ImageNode({ el }: { el: MediaElement }) {
  const large = useStore(
    (s) => Math.max(el.width / (el.crop?.width ?? 1), el.height / (el.crop?.height ?? 1)) * s.viewport.zoom * devicePixelRatio > PREVIEW_SIZE,
  );
  const { image, missing } = useBitmap(el.assetId, large, el.filter);
  const box = { x: el.x, y: el.y, width: el.width, height: el.height };
  return (
    <>
      {image ? (
        <KonvaImage image={image} {...(el.crop && { crop: cropOf(image, el.crop) })} {...box} cornerRadius={RADIUS} opacity={el.opacity ?? 1} />
      ) : (
        <Rect {...box} cornerRadius={RADIUS} fill={TILE} />
      )}
      {missing && (
        <Text
          {...box}
          align="center"
          verticalAlign="middle"
          text="Image unavailable"
          fill={TILE_TEXT}
          fontFamily={fontStack("system")}
          fontSize={13}
        />
      )}
      <Edge el={el} />
    </>
  );
}

/** Decodes an image off the main thread and frees it once it is no longer shown. */
function useBitmap(assetId: string, large: boolean, filter?: PhotoFilter) {
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const asset = await db.assets.get(assetId);
      if (!asset) throw new Error("Missing asset");
      const scale = PREVIEW_SIZE / Math.max(asset.width, asset.height);
      let bitmap =
        large || scale >= 1
          ? await createImageBitmap(asset.blob)
          : await createImageBitmap(asset.blob, {
              resizeWidth: Math.round(asset.width * scale),
              resizeHeight: Math.round(asset.height * scale),
              resizeQuality: "high",
            });
      if (filter && !cancelled) {
        const plain = bitmap;
        bitmap = await createImageBitmap(drawPhoto(plain, { filter }));
        plain.close();
      }
      if (cancelled) bitmap.close();
      else setImage(bitmap);
    }
    load().catch(() => {
      if (!cancelled) setMissing(true);
    });
    return () => {
      cancelled = true;
    };
  }, [assetId, large, filter]);

  useEffect(() => () => image?.close(), [image]);
  return { image, missing };
}
