import { type PointerEvent, type ReactNode, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { bendTo, connectTarget, pointAt, withEnds } from "@/lib/connect";
import { boundsOf, type Handle, toScreen, toWorld } from "@/lib/geometry";
import { arrowLabel, fit } from "@/lib/measure";
import { resizeElements, resizeWay } from "@/lib/resize";
import { beginEdit, getState, recordHistory, updateLive, useStore } from "@/lib/store";
import type { ArrowElement, CanvasElement, Rect } from "@/lib/types";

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

  const target = useStore((s) => (s.targetId ? s.elements[s.targetId] : undefined));

  const world = boundsOf(els);
  if (!world && !target) return null;

  const onScreen = (r: Rect): Rect => ({
    ...toScreen(r, viewport),
    width: r.width * viewport.zoom,
    height: r.height * viewport.zoom,
  });
  // Shows what an arrow would stick to.
  const targetOutline = target && (
    <Outline
      rect={onScreen(target)}
      testId="target"
      className="rounded-[8px] border-[1.5px] border-guide"
    />
  );
  if (!world) return targetOutline;
  const frame = onScreen(world);
  const single = els.length === 1 ? els[0] : undefined;
  const way = single && resizeWay(single);
  const hasText = single?.type === "text" || single?.type === "note";
  const sides: Handle[] = way === "width" || (hasText && frame.height >= 48) ? ["e", "w"] : [];
  const locked = els.some((el) => el.locked);
  const handles = locked ? [] : way === "width" ? sides : [...CORNERS, ...sides];

  if (single?.type === "arrow") {
    return (
      <>
        {targetOutline}
        {single.locked ? (
          <Outline rect={frame} testId="selection" className="rounded-[8px] border border-dashed border-mark/60" />
        ) : (
          <>
            <ArrowEnd arrow={single} end="start" />
            <ArrowEnd arrow={single} end="end" />
            {!editing && <ArrowMiddle arrow={single} />}
          </>
        )}
      </>
    );
  }

  return (
    <>
      {!single &&
        els.map((el) => (
          <Outline key={el.id} rect={onScreen(el)} className="rounded-[8px] border border-mark/40" />
        ))}
      <Outline
        rect={frame}
        testId="selection"
        className={`rounded-[8px] border-mark ${locked ? "border-dashed" : ""} ${single ? "border-[1.5px]" : "border"}`}
      >
        {!editing && handles.map((h) => <ResizeHandle key={h} handle={h} els={els} />)}
      </Outline>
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
        className={`bg-mark ring-1 ring-black/30 transition-transform duration-100 group-hover:scale-125 ${
          isSide ? "h-3.5 w-[5px] rounded-full" : "size-[9px] rounded-full"
        }`}
      />
    </div>
  );
}

/** Handle in the middle of an arrow, which bends it. */
function ArrowMiddle({ arrow }: { arrow: ArrowElement }) {
  const viewport = useStore((s) => s.viewport);
  const before = useRef<ArrowElement | null>(null);
  // Below the text, so that it stays readable.
  const down = ((arrowLabel(arrow)?.height ?? 0) / 2) * viewport.zoom + (arrow.text ? 10 : 0);
  const middle = toScreen(pointAt(arrow, 0.5), viewport);
  const p = { x: middle.x, y: middle.y + down };
  const length = Math.hypot(arrow.end.x - arrow.start.x, arrow.end.y - arrow.start.y);
  if (length * viewport.zoom < 60) return null;

  function onPointerUp() {
    if (!before.current) return;
    recordHistory({ [arrow.id]: before.current });
    before.current = null;
    useStore.setState({ moving: false });
  }

  return (
    <div
      data-ui
      data-testid="arrow-middle"
      className="group absolute -top-3 -left-3 grid size-6 cursor-move touch-none place-items-center pointer-coarse:-top-[18px] pointer-coarse:-left-[18px] pointer-coarse:size-9"
      style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        before.current = arrow;
        useStore.setState({ moving: true });
      }}
      onPointerMove={(event) => {
        if (!before.current) return;
        const { zoom } = getState().viewport;
        const bend = bendTo(arrow, toWorld({ x: event.clientX, y: event.clientY - down }, getState().viewport));
        const { bend: _, ...straight } = arrow;
        // Straight again when it is nearly straight.
        const next = Math.abs(bend) * length * zoom < 6 ? straight : { ...arrow, bend };
        updateLive({ [arrow.id]: withEnds(next, arrow.start, arrow.end) });
      }}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => beginEdit(arrow.id)}
    >
      <div className="size-[9px] rounded-full bg-canvas ring-2 ring-mark transition-transform duration-100 group-hover:scale-125" />
    </div>
  );
}

/** Handle at one end of an arrow. Let go over an item, the arrow sticks to it. */
function ArrowEnd({ arrow, end }: { arrow: ArrowElement; end: "start" | "end" }) {
  const viewport = useStore((s) => s.viewport);
  const before = useRef<ArrowElement | null>(null);
  const p = toScreen(arrow[end], viewport);

  function onPointerMove(event: PointerEvent) {
    if (!before.current) return;
    const { elements, viewport: view } = getState();
    const at = toWorld({ x: event.clientX, y: event.clientY }, view);
    const otherId = end === "start" ? arrow.endId : arrow.startId;
    const hit = connectTarget(Object.values(elements), at);
    const target = hit && hit.id !== otherId ? hit.id : undefined;
    const key = end === "start" ? "startId" : "endId";
    const next = { ...arrow };
    delete next[key];
    if (target) next[key] = target;
    const ends = end === "start" ? ([at, arrow.end] as const) : ([arrow.start, at] as const);
    updateLive({ [arrow.id]: withEnds(next, ...ends) });
    useStore.setState({ targetId: target ?? null });
  }

  function onPointerUp() {
    if (!before.current) return;
    recordHistory({ [arrow.id]: before.current });
    before.current = null;
    useStore.setState({ moving: false, targetId: null });
  }

  return (
    <div
      data-ui
      data-testid={`arrow-${end}`}
      className="group absolute -top-3 -left-3 grid size-6 cursor-move touch-none place-items-center pointer-coarse:-top-[18px] pointer-coarse:-left-[18px] pointer-coarse:size-9"
      style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        before.current = arrow;
        useStore.setState({ moving: true });
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="size-[11px] rounded-full bg-mark ring-2 ring-canvas transition-transform duration-100 group-hover:scale-125" />
    </div>
  );
}
