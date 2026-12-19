import { type PointerEvent, type ReactNode, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { boundsOf, type Handle, toScreen } from "@/lib/geometry";
import { fit } from "@/lib/measure";
import { resizeElements } from "@/lib/resize";
import { getState, recordHistory, updateLive, useStore } from "@/lib/store";
import type { CanvasElement, Rect } from "@/lib/types";
import { SelectionBar } from "./SelectionBar";

const HANDLES: Record<Handle, string> = {
  nw: "top-0 left-0 cursor-nwse-resize",
  ne: "top-0 left-full cursor-nesw-resize",
  se: "top-full left-full cursor-nwse-resize",
  sw: "top-full left-0 cursor-nesw-resize",
  e: "top-1/2 left-full cursor-ew-resize",
  w: "top-1/2 left-0 cursor-ew-resize",
};
const CORNERS: Handle[] = ["nw", "ne", "se", "sw"];
/** Distance between an element and its outline. */
const GAP = 3;

export function SelectionFrame() {
  const els = useStore(useShallow((s) => s.selection.flatMap((id) => s.elements[id] ?? [])));
  const viewport = useStore((s) => s.viewport);
  const editing = useStore((s) => s.editingId !== null);
  const moving = useStore((s) => s.moving);

  const world = boundsOf(els);
  if (!world) return null;

  const onScreen = (r: Rect): Rect => ({
    ...toScreen(r, viewport),
    width: r.width * viewport.zoom,
    height: r.height * viewport.zoom,
  });
  const frame = onScreen(world);
  const single = els.length === 1 ? els[0] : undefined;
  const hasText = single?.type === "text" || single?.type === "note";
  const handles = hasText && frame.height >= 48 ? [...CORNERS, "e" as const, "w" as const] : CORNERS;

  return (
    <>
      {!single &&
        els.map((el) => (
          <Outline key={el.id} rect={onScreen(el)} className="rounded-[8px] border border-white/40" />
        ))}
      <Outline
        rect={frame}
        testId="selection"
        className={`rounded-[8px] border-ink ${single ? "border-[1.5px]" : "border"}`}
      >
        {!editing && handles.map((h) => <ResizeHandle key={h} handle={h} els={els} />)}
      </Outline>
      {!editing && !moving && (
        <SelectionBar key={els.map((el) => el.id).join()} els={els} frame={frame} />
      )}
    </>
  );
}

function Outline(p: { rect: Rect; className: string; testId?: string; children?: ReactNode }) {
  return (
    <div
      data-testid={p.testId}
      className="pointer-events-none absolute top-0 left-0"
      style={{
        transform: `translate(${p.rect.x - GAP}px, ${p.rect.y - GAP}px)`,
        width: p.rect.width + GAP * 2,
        height: p.rect.height + GAP * 2,
      }}
    >
      <div className={`absolute inset-0 ${p.className}`} />
      {p.children}
    </div>
  );
}

function ResizeHandle({ handle, els }: { handle: Handle; els: CanvasElement[] }) {
  const drag = useRef<{ x: number; y: number; starts: CanvasElement[] } | null>(null);
  const isSide = handle === "e" || handle === "w";

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, starts: els };
    useStore.setState({ moving: true });
  }

  function onPointerMove(event: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const { zoom } = getState().viewport;
    const dx = (event.clientX - d.x) / zoom;
    const dy = (event.clientY - d.y) / zoom;
    const next = resizeElements(d.starts, handle, dx, dy, fit);
    updateLive(Object.fromEntries(next.map((el) => [el.id, el])));
  }

  function onPointerUp() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    useStore.setState({ moving: false });
    recordHistory(Object.fromEntries(d.starts.map((el) => [el.id, el])));
  }

  return (
    <div
      data-ui
      data-handle={handle}
      className={`group pointer-events-auto absolute grid size-6 -translate-x-1/2 -translate-y-1/2 touch-none place-items-center pointer-coarse:size-9 ${HANDLES[handle]}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        className={`bg-ink ring-1 ring-black/30 transition-transform duration-100 group-hover:scale-125 ${
          isSide ? "h-3.5 w-[5px] rounded-full" : "size-[9px] rounded-full"
        }`}
      />
    </div>
  );
}
