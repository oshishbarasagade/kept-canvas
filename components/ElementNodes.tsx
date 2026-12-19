import { memo, useEffect, useState } from "react";
import { Group, Image as KonvaImage, Rect, Text } from "react-konva";
import { db } from "@/lib/db";
import { intersects, visibleWorld } from "@/lib/geometry";
import { FONT, LINE_HEIGHT, NOTE } from "@/lib/measure";
import { useStore } from "@/lib/store";
import type { CanvasElement, MediaElement, NoteElement, TextElement } from "@/lib/types";

export const RADIUS = 6;
export const COLORS = {
  paper: "#efeee9",
  paperInk: "#26272c",
  ink: "#ecebe7",
  tile: "#2b2c32",
  faint: "#8b8a8e",
};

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
  if (el.type === "note") return <NoteNode el={el} editing={editing} />;
  if (el.type === "text") return editing ? null : <TextNode el={el} />;
  if (isLive(el)) return <Opening el={el} />;
  return <ImageNode el={el} />;
});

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
    stroke="rgba(255,255,255,0.07)"
    strokeWidth={1}
    strokeScaleEnabled={false}
  />
);

const NoteNode = ({ el, editing }: { el: NoteElement; editing: boolean }) => (
  <Group x={el.x} y={el.y}>
    <Rect width={el.width} height={el.height} cornerRadius={RADIUS} fill={COLORS.paper} />
    {!editing && (
      <Text
        x={NOTE.padding}
        y={NOTE.padding}
        width={Math.max(el.width - NOTE.padding * 2, 1)}
        text={el.text || "Write a note…"}
        fill={COLORS.paperInk}
        opacity={el.text ? 1 : 0.4}
        fontFamily={FONT}
        fontSize={NOTE.fontSize}
        lineHeight={LINE_HEIGHT}
      />
    )}
  </Group>
);

const TextNode = ({ el }: { el: TextElement }) => (
  <Text
    x={el.x}
    y={el.y}
    width={el.width}
    wrap={el.autoWidth ? "none" : "word"}
    text={el.text}
    fill={COLORS.ink}
    fontFamily={FONT}
    fontSize={el.fontSize}
    lineHeight={LINE_HEIGHT}
  />
);

function ImageNode({ el }: { el: MediaElement }) {
  const large = useStore(
    (s) => Math.max(el.width, el.height) * s.viewport.zoom * devicePixelRatio > PREVIEW_SIZE,
  );
  const { image, missing } = useBitmap(el.assetId, large);
  const box = { x: el.x, y: el.y, width: el.width, height: el.height };
  return (
    <>
      {image ? (
        <KonvaImage image={image} {...box} cornerRadius={RADIUS} />
      ) : (
        <Rect {...box} cornerRadius={RADIUS} fill={COLORS.tile} />
      )}
      {missing && (
        <Text
          {...box}
          align="center"
          verticalAlign="middle"
          text="Image unavailable"
          fill={COLORS.faint}
          fontFamily={FONT}
          fontSize={13}
        />
      )}
      <Edge el={el} />
    </>
  );
}

/** Decodes an image off the main thread and frees it once it is no longer shown. */
function useBitmap(assetId: string, large: boolean) {
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const asset = await db.assets.get(assetId);
      if (!asset) throw new Error("Missing asset");
      const scale = PREVIEW_SIZE / Math.max(asset.width, asset.height);
      const bitmap =
        large || scale >= 1
          ? await createImageBitmap(asset.blob)
          : await createImageBitmap(asset.blob, {
              resizeWidth: Math.round(asset.width * scale),
              resizeHeight: Math.round(asset.height * scale),
              resizeQuality: "high",
            });
      if (cancelled) bitmap.close();
      else setImage(bitmap);
    }
    load().catch(() => {
      if (!cancelled) setMissing(true);
    });
    return () => {
      cancelled = true;
    };
  }, [assetId, large]);

  useEffect(() => () => image?.close(), [image]);
  return { image, missing };
}
