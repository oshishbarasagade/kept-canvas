import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { Layer, Stage } from "react-konva";
import { copySelection, hasCopiedElements, pasteElements, pasteText } from "@/lib/actions";
import { boundsOf, hitTest, intersects, snap, toScreen, toWorld, visibleWorld, zoomAt } from "@/lib/geometry";
import { fitText, NOTE, TEXT } from "@/lib/measure";
import {
  beginEdit,
  deleteSelection,
  createAndEdit,
  endEdit,
  getState,
  recordHistory,
  select,
  setViewport,
  topZ,
  updateLive,
  useStore,
} from "@/lib/store";
import type { CanvasElement, Changes, Point, Rect, Viewport } from "@/lib/types";
import { addFiles } from "@/lib/workspace";
import { ElementNodes } from "./ElementNodes";
import { LiveMediaLayer, VideoControls } from "./LiveMedia";
import { SelectionFrame } from "./SelectionFrame";
import { TextEditor } from "./TextEditor";

const DRAG_THRESHOLD = 4;
/** Distance on screen at which a moving item snaps into line. */
const SNAP_DISTANCE = 6;

type Gesture =
  | { kind: "pan"; start: Point; viewport: Viewport }
  | { kind: "press"; start: Point; hit: CanvasElement; wasSelected: boolean }
  | { kind: "move"; start: Point; els: CanvasElement[]; others: Rect[] }
  | { kind: "box"; start: Point; before: string[] }
  | { kind: "place"; tool: "note" | "text" }
  | { kind: "pinch"; distance: number; center: Point; viewport: Viewport };

const isUi = (target: EventTarget) => (target as HTMLElement).closest("[data-ui]") !== null;

function place(tool: "note" | "text", at: Point) {
  const id = crypto.randomUUID();
  const z = topZ() + 1;
  const { canvasId } = getState();
  if (tool === "note") {
    const { width, height } = NOTE;
    createAndEdit({
      id,
      canvasId,
      type: "note",
      x: at.x - width / 2,
      y: at.y - height / 2,
      width,
      height,
      z,
      text: "",
    });
  } else {
    const el = fitText({
      id,
      canvasId,
      type: "text",
      ...at,
      width: 0,
      height: 0,
      z,
      text: "",
      fontSize: TEXT.fontSize,
      autoWidth: true,
    });
    createAndEdit({ ...el, y: at.y - el.height / 2 });
  }
}

export function Canvas() {
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const lastPointer = useRef<Point | null>(null);
  const lastTap = useRef({ id: "", time: 0 });
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const [box, setBox] = useState<Rect | null>(null);
  const [dropping, setDropping] = useState(false);
  const tool = useStore((s) => s.tool);
  const isEmpty = useStore((s) => Object.keys(s.elements).length === 0);

  useEffect(() => {
    const el = root.current!;
    const measure = () =>
      useStore.setState({ screen: { width: el.clientWidth, height: el.clientHeight } });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Not passive, so the page itself never scrolls or zooms.
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      const overCanvas = root.current!.contains(event.target as Node);
      if (event.ctrlKey || overCanvas) event.preventDefault();
      if (!overCanvas) return;
      const { viewport, settings } = getState();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      let dx = event.deltaX * unit;
      let dy = event.deltaY * unit;
      const pinch = event.ctrlKey || event.metaKey;
      if (pinch || settings.wheelMode === "zoom") {
        // Pinch gestures send small steps, wheels send large ones. The limit evens them out.
        const step = Math.max(-40, Math.min(40, dy)) * (pinch ? 0.008 : 0.005);
        const anchor = { x: event.clientX, y: event.clientY };
        setViewport(zoomAt(viewport, anchor, viewport.zoom * Math.exp(-step)));
        return;
      }
      if (event.shiftKey && !dx) [dx, dy] = [dy, 0];
      setViewport({ ...viewport, x: viewport.x - dx, y: viewport.y - dy });
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);

  // Hold space to pan from anywhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      if (event.type === "keyup") return setSpace(false);
      if (event.target !== document.body) return;
      event.preventDefault();
      setSpace(true);
    };
    const reset = () => setSpace(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", reset);
    };
  }, []);

  // Files dropped anywhere in the window, or pasted.
  useEffect(() => {
    const dialogOpen = () => document.querySelector("dialog[open]") !== null;
    const onDragOver = (event: DragEvent) => {
      event.preventDefault();
      const hasFiles = !!event.dataTransfer?.types.includes("Files") && !dialogOpen();
      if (event.dataTransfer) event.dataTransfer.dropEffect = hasFiles ? "copy" : "none";
      setDropping(hasFiles);
    };
    const onDragLeave = (event: DragEvent) => {
      if (!event.relatedTarget) setDropping(false);
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      setDropping(false);
      if (dialogOpen()) return;
      const files = [...(event.dataTransfer?.files ?? [])];
      void addFiles(files, { x: event.clientX, y: event.clientY });
    };
    const isTyping = (event: Event) =>
      (event.target as HTMLElement).closest?.("input, textarea") != null;
    const onCopy = (event: ClipboardEvent) => {
      if (isTyping(event) || dialogOpen() || !event.clipboardData) return;
      if (!copySelection(event.clipboardData)) return;
      event.preventDefault();
      if (event.type === "cut") deleteSelection();
    };
    const onPaste = (event: ClipboardEvent) => {
      const data = event.clipboardData;
      if (!data || dialogOpen()) return;
      const files = [...data.files];
      const typing = isTyping(event);
      const text = data.getData("text/plain");
      if (typing && (text || !files.length)) return;
      event.preventDefault();
      const { screen, viewport } = getState();
      const at = lastPointer.current ?? { x: screen.width / 2, y: screen.height / 2 };
      if (hasCopiedElements(data)) void pasteElements(data, toWorld(at, viewport));
      // Office apps add a picture of copied text. The text is what is wanted.
      else if (files.length && !data.types.includes("text/rtf")) void addFiles(files, at);
      else if (text.trim()) pasteText(text, toWorld(at, viewport));
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCopy);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCopy);
      window.removeEventListener("paste", onPaste);
    };
  }, []);

  function finishGesture() {
    const g = gesture.current;
    gesture.current = null;
    setPanning(false);
    setBox(null);
    if (g?.kind === "box") useStore.setState({ moving: false });
    if (g?.kind !== "move") return;
    recordHistory(Object.fromEntries(g.els.map((el) => [el.id, el])));
    useStore.setState({ moving: false, guides: [] });
  }

  function startPan(p: Point) {
    gesture.current = { kind: "pan", start: p, viewport: getState().viewport };
    setPanning(true);
  }

  function startPinch() {
    const [a, b] = [...pointers.current.values()] as [Point, Point];
    finishGesture();
    gesture.current = {
      kind: "pinch",
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      viewport: getState().viewport,
    };
  }

  function moveTo(g: Extract<Gesture, { kind: "move" }>, p: Point, free: boolean) {
    const { zoom } = getState().viewport;
    let dx = (p.x - g.start.x) / zoom;
    let dy = (p.y - g.start.y) / zoom;
    const start = boundsOf(g.els)!;
    const moved = { ...start, x: start.x + dx, y: start.y + dy };
    const snapped = snap(moved, free ? [] : g.others, SNAP_DISTANCE / zoom);
    dx += snapped.x;
    dy += snapped.y;
    updateLive(
      Object.fromEntries(g.els.map((el) => [el.id, { ...el, x: el.x + dx, y: el.y + dy }])),
    );
    useStore.setState({ guides: snapped.guides });
  }

  function drawBox(g: Extract<Gesture, { kind: "box" }>, p: Point) {
    if (!box && Math.hypot(p.x - g.start.x, p.y - g.start.y) < DRAG_THRESHOLD) return;
    const { elements, viewport } = getState();
    const rect = {
      x: Math.min(g.start.x, p.x),
      y: Math.min(g.start.y, p.y),
      width: Math.abs(p.x - g.start.x),
      height: Math.abs(p.y - g.start.y),
    };
    const area = {
      ...toWorld(rect, viewport),
      width: rect.width / viewport.zoom,
      height: rect.height / viewport.zoom,
    };
    const touched = Object.values(elements).filter((el) => intersects(el, area)).map((el) => el.id);
    setBox(rect);
    useStore.setState({ moving: true });
    select([...new Set([...g.before, ...touched])]);
  }

  function onPointerDown(event: ReactPointerEvent) {
    if (isUi(event.target)) return;
    const p = { x: event.clientX, y: event.clientY };
    root.current!.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, p);
    if (pointers.current.size === 2) return startPinch();
    if (pointers.current.size > 2 || gesture.current) return;

    endEdit();
    // Leave any focused field or button, so that shortcuts reach the canvas again.
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (event.button === 1 || (event.button === 0 && space)) return startPan(p);
    if (event.button !== 0) return;

    const { elements, selection, viewport, tool: current } = getState();
    if (current === "note" || current === "text") {
      gesture.current = { kind: "place", tool: current };
      return;
    }
    const hit = hitTest(Object.values(elements), toWorld(p, viewport));
    if (!hit) {
      if (!event.shiftKey) select([]);
      // A finger has no wheel or space bar, so it pans. A mouse or pen draws a selection box.
      if (event.pointerType === "touch") return startPan(p);
      gesture.current = { kind: "box", start: p, before: event.shiftKey ? selection : [] };
      return;
    }
    const wasSelected = selection.includes(hit.id);
    if (event.shiftKey) {
      select(wasSelected ? selection.filter((id) => id !== hit.id) : [...selection, hit.id]);
    } else if (!wasSelected) {
      select([hit.id]);
    }
    gesture.current = { kind: "press", start: p, hit, wasSelected };
  }

  function onPointerMove(event: ReactPointerEvent) {
    const p = { x: event.clientX, y: event.clientY };
    lastPointer.current = p;
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, p);
    const g = gesture.current;

    if (g?.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const zoomed = zoomAt(g.viewport, g.center, (g.viewport.zoom * distance) / g.distance);
      setViewport({
        ...zoomed,
        x: zoomed.x + (a.x + b.x) / 2 - g.center.x,
        y: zoomed.y + (a.y + b.y) / 2 - g.center.y,
      });
    } else if (g?.kind === "pan") {
      setViewport({
        ...g.viewport,
        x: g.viewport.x + p.x - g.start.x,
        y: g.viewport.y + p.y - g.start.y,
      });
    } else if (g?.kind === "press") {
      if (Math.hypot(p.x - g.start.x, p.y - g.start.y) < DRAG_THRESHOLD) return;
      const { elements, selection } = getState();
      if (!selection.includes(g.hit.id)) return;
      const els = selection.flatMap((id) => elements[id] ?? []);
      const { viewport, screen } = getState();
      const view = visibleWorld(viewport, screen);
      const move: Gesture = {
        kind: "move",
        start: g.start,
        els,
        // Aligning with something out of sight would only be confusing.
        others: Object.values(elements).filter(
          (el) => !selection.includes(el.id) && intersects(el, view),
        ),
      };
      gesture.current = move;
      useStore.setState({ moving: true });
      moveTo(move, p, event.ctrlKey || event.metaKey);
    } else if (g?.kind === "move") {
      moveTo(g, p, event.ctrlKey || event.metaKey);
    } else if (g?.kind === "box") {
      drawBox(g, p);
    }
  }

  function onPointerUp(event: ReactPointerEvent) {
    if (!pointers.current.delete(event.pointerId)) return;
    const g = gesture.current;
    if (g?.kind === "pinch") {
      gesture.current = null;
      // A finger that stays on the glass keeps panning from where it is.
      const [rest] = pointers.current.values();
      if (rest) startPan(rest);
      return;
    }
    const completed = event.type === "pointerup";
    if (completed && g?.kind === "place") {
      gesture.current = null;
      place(g.tool, toWorld({ x: event.clientX, y: event.clientY }, getState().viewport));
      return;
    }
    if (completed && g?.kind === "press" && !event.shiftKey) {
      const { id } = g.hit;
      const now = performance.now();
      const doubled = lastTap.current.id === id && now - lastTap.current.time < 400;
      lastTap.current = { id, time: now };
      const tappedAgain = event.pointerType === "touch" && g.wasSelected;
      if (doubled || tappedAgain) beginEdit(id);
      if (getState().editingId !== id) select([id]);
    }
    finishGesture();
  }

  const cursor = panning
    ? "cursor-grabbing"
    : space
      ? "cursor-grab"
      : tool === "note"
        ? "cursor-crosshair"
        : tool === "text"
          ? "cursor-text"
          : "cursor-default";

  return (
    <div
      ref={root}
      data-testid="canvas"
      role="application"
      aria-label="Canvas"
      className={`fixed inset-0 touch-none overflow-hidden bg-canvas ${cursor}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      // Focus is handled above. The default would take it from a note that was just opened.
      onMouseDown={(event) => !isUi(event.target) && event.preventDefault()}
      onContextMenu={(event) => !isUi(event.target) && event.preventDefault()}
    >
      {/* Videos and animated images play below the canvas and show through openings in it. */}
      <LiveMediaLayer />
      <CanvasStage />
      {isEmpty && tool === "select" && <EmptyHint />}
      <VideoControls />
      <TextEditor />
      <SelectionFrame />
      <Guides />
      {box && (
        <div
          data-testid="box"
          className="pointer-events-none absolute top-0 left-0 border border-white/[0.14] bg-white/[0.07]"
          style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.width, height: box.height }}
        />
      )}
      {dropping && (
        <div className="pointer-events-none absolute inset-2 z-40 animate-fade rounded-[14px] border-[1.5px] border-dashed border-white/25 bg-white/[0.025]" />
      )}
    </div>
  );
}

/** Hairlines that show what the moving item lines up with. */
function Guides() {
  const guides = useStore((s) => s.guides);
  const viewport = useStore((s) => s.viewport);
  return guides.map((g) => {
    const vertical = g.axis === "x";
    const start = toScreen(vertical ? { x: g.at, y: g.from } : { x: g.from, y: g.at }, viewport);
    const length = (g.to - g.from) * viewport.zoom;
    return (
      <div
        key={`${g.axis}${g.at}`}
        data-testid="guide"
        className="pointer-events-none absolute top-0 left-0 bg-guide"
        style={{
          transform: `translate(${Math.round(start.x)}px, ${Math.round(start.y)}px)`,
          width: vertical ? 1 : length,
          height: vertical ? length : 1,
        }}
      />
    );
  });
}

function CanvasStage() {
  const { width, height } = useStore((s) => s.screen);
  const { x, y, zoom } = useStore((s) => s.viewport);
  if (!width || !height) return null;
  return (
    <div className="pointer-events-none absolute inset-0">
      <Stage
        width={width}
        height={height}
        x={x}
        y={y}
        scaleX={zoom}
        scaleY={zoom}
        listening={false}
      >
        <Layer listening={false}>
          <ElementNodes />
        </Layer>
      </Stage>
    </div>
  );
}

function EmptyHint() {
  return (
    <div className="pointer-events-none absolute inset-0 grid animate-fade place-items-center px-20 text-center">
      <div>
        <p className="text-[15px] font-medium text-muted">
          <span className="pointer-coarse:hidden">Drop images or videos anywhere</span>
          <span className="hidden pointer-coarse:inline">Add a note, image or video</span>
        </p>
        <p className="mt-1.5 text-faint">Everything stays on this device.</p>
      </div>
    </div>
  );
}
