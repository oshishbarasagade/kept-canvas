import { type CSSProperties, type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { Layer, Stage } from "react-konva";
import { openLink, tickTask } from "@/lib/actions";
import { seekAudio, toggleAudio } from "@/lib/audio";
import { forgetCopied, onCopyEvent, pasteFrom } from "@/lib/clipboard";
import { addCard, addKanban, addMoney, addPlan } from "@/lib/cards";
import { columnFoot } from "@/lib/columns";
import { beginCreation, type Creation, isDrawingTool } from "@/lib/create";
import { withContents, withGroups } from "@/lib/frames";
import { boundsOf, contains, intersects, snap, toScreen, toWorld, visibleWorld, zoomAt } from "@/lib/geometry";
import { hitTest } from "@/lib/hit";
import { isTextField } from "@/lib/platform";
import { fit, fitText, NOTE, TABLE, TEXT, TODO } from "@/lib/measure";
import { audioHit, dueHit, linkHit, noteHit, todoHit } from "@/lib/paint";
import { moveElement } from "@/lib/resize";
import {
  commit,
  createAndEdit,
  endEdit,
  getState,
  recordHistory,
  select,
  setViewport,
  toolColor,
  topZ,
  updateLive,
  useStore,
} from "@/lib/store";
import { type CanvasElement, canKeep, type Point, type Rect, type Viewport } from "@/lib/types";
import { isOverPanel, keepForLater } from "@/lib/unsorted";
import { addFiles, followNoteLink, openOrEdit } from "@/lib/workspace";
import { ElementNodes } from "./ElementNodes";
import { LiveMediaLayer, VideoControls } from "./LiveMedia";
import { LinkPlayer } from "./LinkPlayer";
import { SelectionFrame } from "./SelectionFrame";
import { TextEditor } from "./TextEditor";

const DRAG_THRESHOLD = 4;
/** Distance on screen at which a moving item snaps into line. */
const SNAP_DISTANCE = 6;
/** How close to a thin line a click still counts, on screen. */
const REACH = { mouse: 6, touch: 14 };

type PlaceTool = "note" | "text" | "todo" | "link" | "table" | "board" | "kanban" | "countdown" | "money" | "plan";
const PLACE_TOOLS: string[] = ["note", "text", "todo", "link", "table", "board", "kanban", "countdown", "money", "plan"] satisfies PlaceTool[];

type Gesture =
  | { kind: "pan"; start: Point; viewport: Viewport }
  | { kind: "press"; start: Point; hit: CanvasElement; wasSelected: boolean }
  | { kind: "move"; start: Point; before: CanvasElement[]; els: CanvasElement[]; others: Rect[] }
  | { kind: "create"; creation: Creation }
  | { kind: "box"; start: Point; before: string[] }
  | { kind: "place"; tool: PlaceTool }
  | { kind: "pinch"; distance: number; center: Point; viewport: Viewport };

const isUi = (target: EventTarget) => (target as HTMLElement).closest("[data-ui]") !== null;

const hitAt = (p: Point, touch: boolean) => {
  const { elements, viewport } = getState();
  const reach = (touch ? REACH.touch : REACH.mouse) / viewport.zoom;
  return hitTest(Object.values(elements), toWorld(p, viewport), reach);
};

/** The buttons drawn on audio and link cards, and the boxes of to-do lists. */
function cardAction(el: CanvasElement, p: Point): (() => void) | null {
  if (el.type === "link") {
    const part = linkHit(el, p);
    if (part === "play") return () => useStore.setState({ playerId: el.id });
    return part && (() => void openLink(el.url));
  }
  if (el.type === "note") {
    const name = noteHit(el, p);
    return name === null ? null : () => followNoteLink(el, name);
  }
  if (el.type === "todo") {
    if (el.locked) return null;
    const dated = dueHit(el, p);
    if (dated >= 0) return () => useStore.setState({ dating: { id: el.id, index: dated } });
    const index = todoHit(el, p);
    return index < 0 ? null : () => tickTask(el.id, index);
  }
  if (el.type === "frame") return el.stack && !el.locked && contains(columnFoot(el), p) ? () => addCard(el) : null;
  if (el.type !== "audio") return null;
  const part = audioHit(el, p);
  if (part === null) return null;
  return () => void (part === "toggle" ? toggleAudio(el) : seekAudio(el, part));
}

/** Arrows that are moved away from the items they stick to come loose. */
function loosen(el: CanvasElement, moving: Set<string>): CanvasElement {
  if (el.type !== "arrow") return el;
  const { startId, endId, ...loose } = el;
  return {
    ...loose,
    ...(startId && moving.has(startId) && { startId }),
    ...(endId && moving.has(endId) && { endId }),
  };
}

function place(tool: PlaceTool, at: Point) {
  if (tool === "board") return useStore.setState({ boarding: { at }, tool: "select" });
  if (tool === "link") return useStore.setState({ linking: { at }, tool: "select" });
  if (tool === "countdown") return useStore.setState({ counting: { at }, tool: "select" });
  if (tool === "money") return addMoney(at);
  if (tool === "plan") return addPlan(at);
  if (tool === "kanban") {
    useStore.setState({ tool: "select" });
    return addKanban(at);
  }
  const id = crypto.randomUUID();
  const z = topZ() + 1;
  const { canvasId } = getState();
  if (tool === "todo") {
    const items = [{ text: "", done: false }];
    const el = fit({ id, canvasId, type: "todo", ...at, width: TODO.width, height: 0, z, items, ...toolColor(tool) });
    return createAndEdit({ ...el, x: at.x - el.width / 2, y: at.y - el.height / 2 });
  }
  if (tool === "table") {
    const cells = Array.from({ length: 3 }, () => ["", "", ""]);
    const el = fit({ id, canvasId, type: "table", ...at, width: TABLE.width, height: 0, z, cells, ...toolColor(tool) });
    return createAndEdit({ ...el, x: at.x - el.width / 2, y: at.y - el.height / 2 });
  }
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
      ...toolColor(tool),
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
      ...toolColor(tool),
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
  const [overButton, setOverButton] = useState(false);
  const [dropping, setDropping] = useState(false);
  const tool = useStore((s) => s.tool);
  const erasing = useStore((s) => s.tool === "draw" && s.options.draw === "eraser");
  const grid = useGrid();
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
      const at = { x: event.clientX, y: event.clientY };
      void addFiles(files, isOverPanel(at) ? "unsorted" : at);
    };
    const isTyping = (event: Event) =>
      isTextField(event.target);
    const onCopy = (event: ClipboardEvent) => {
      if (isTyping(event)) return forgetCopied();
      if (!dialogOpen()) onCopyEvent(event);
    };
    const onPaste = (event: ClipboardEvent) => {
      const data = event.clipboardData;
      if (!data || dialogOpen()) return;
      if (isTyping(event) && (data.getData("text/plain") || !data.files.length)) return;
      event.preventDefault();
      // Files pasted into the field of the panel belong there.
      if (isTyping(event) && (event.target as HTMLElement).closest("[data-unsorted]")) {
        return void addFiles([...data.files], "unsorted");
      }
      const { screen } = getState();
      pasteFrom(data, lastPointer.current ?? { x: screen.width / 2, y: screen.height / 2 });
    };
    // In another window, something else may be copied.
    window.addEventListener("blur", forgetCopied);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCopy);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("blur", forgetCopied);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCopy);
      window.removeEventListener("paste", onPaste);
    };
  }, []);

  function finishGesture(cancelled = false) {
    const g = gesture.current;
    gesture.current = null;
    if (g?.kind === "create") {
      g.creation.end(cancelled);
      useStore.setState({ moving: false });
    }
    setPanning(false);
    setBox(null);
    if (g?.kind === "box") useStore.setState({ moving: false });
    if (g?.kind !== "move") return;
    recordHistory(Object.fromEntries(g.before.map((el) => [el.id, el])));
    useStore.setState({ moving: false, guides: [], overUnsorted: false });
  }

  function startPan(p: Point) {
    gesture.current = { kind: "pan", start: p, viewport: getState().viewport };
    setPanning(true);
  }

  function startPinch() {
    const [a, b] = [...pointers.current.values()] as [Point, Point];
    finishGesture(true);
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
      Object.fromEntries(g.els.map((el) => [el.id, moveElement(el, dx, dy)])),
    );
    const overUnsorted = isOverPanel(p) && g.before.every(canKeep);
    useStore.setState({ guides: overUnsorted ? [] : snapped.guides, overUnsorted });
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
    const touched = Object.values(elements).filter((el) => !el.locked && intersects(el, area)).map((el) => el.id);
    setBox(rect);
    useStore.setState({ moving: true });
    select(withGroups([...new Set([...g.before, ...touched])], elements));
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

    // The panel with the emojis makes room for the canvas.
    if (getState().tool === "emoji") useStore.setState({ tool: "select" });
    const { selection, viewport, tool: current } = getState();
    if (isDrawingTool(current)) {
      const creation = beginCreation(current, toWorld(p, viewport));
      gesture.current = { kind: "create", creation };
      useStore.setState({ moving: true });
      return;
    }
    if (PLACE_TOOLS.includes(current)) {
      gesture.current = { kind: "place", tool: current as PlaceTool };
      return;
    }
    const hit = hitAt(p, event.pointerType === "touch");
    if (!hit) {
      if (!event.shiftKey) select([]);
      // A finger has no wheel or space bar, so it pans. A mouse or pen draws a selection box.
      if (event.pointerType === "touch") return startPan(p);
      gesture.current = { kind: "box", start: p, before: event.shiftKey ? selection : [] };
      return;
    }
    const wasSelected = selection.includes(hit.id);
    if (event.shiftKey) {
      const whole = withGroups([hit.id], getState().elements);
      select(wasSelected ? selection.filter((id) => !whole.includes(id)) : [...new Set([...selection, ...whole])]);
    } else if (!wasSelected) {
      select(withGroups([hit.id], getState().elements));
    }
    gesture.current = { kind: "press", start: p, hit, wasSelected };
  }

  function onPointerMove(event: ReactPointerEvent) {
    const p = { x: event.clientX, y: event.clientY };
    lastPointer.current = p;
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, p);
    const g = gesture.current;

    if (!g) {
      const { tool: current, viewport } = getState();
      const over = current === "select" && event.pointerType === "mouse" ? hitAt(p, false) : null;
      setOverButton(!!over && cardAction(over, toWorld(p, viewport)) !== null);
    } else if (g.kind === "create") {
      const { viewport } = getState();
      const events = event.nativeEvent.getCoalescedEvents?.() ?? [];
      const steps = events.length ? events : [event];
      const points = steps.map((e) => toWorld({ x: e.clientX, y: e.clientY }, viewport));
      g.creation.move(points, event.shiftKey);
    } else if (g.kind === "pinch") {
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
      if (g.hit.locked) {
        // Locked items are like the canvas itself: dragging starts a selection on top of them.
        if (event.pointerType === "touch") return startPan(p);
        const others = event.shiftKey ? selection.filter((id) => id !== g.hit.id) : [];
        const around: Gesture = { kind: "box", start: g.start, before: others };
        gesture.current = around;
        return drawBox(around, p);
      }
      if (!selection.includes(g.hit.id)) return;
      const before = withContents(
        selection.flatMap((id) => elements[id] ?? []),
        Object.values(elements),
      ).filter((el) => !el.locked);
      const moving = new Set(before.map((el) => el.id));
      const { viewport, screen } = getState();
      const view = visibleWorld(viewport, screen);
      const move: Gesture = {
        kind: "move",
        start: g.start,
        before,
        els: before.map((el) => loosen(el, moving)),
        // Aligning with something out of sight would only be confusing.
        others: Object.values(elements).filter(
          (el) => !moving.has(el.id) && el.type !== "arrow" && el.type !== "draw" && intersects(el, view),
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
    if (completed && g?.kind === "move" && getState().overUnsorted) {
      // Back to where they were first, so that undo puts them there.
      updateLive(Object.fromEntries(g.before.map((el) => [el.id, el])));
      finishGesture();
      return keepForLater(g.before);
    }
    if (completed && g?.kind === "place") {
      gesture.current = null;
      place(g.tool, toWorld({ x: event.clientX, y: event.clientY }, getState().viewport));
      return;
    }
    const p = { x: event.clientX, y: event.clientY };
    const { viewport, elements } = getState();
    if (completed && (g?.kind === "box" || g?.kind === "pan") && event.button === 0 && !box && !space) {
      // A click on the empty area of a frame selects the frame.
      const still = Math.hypot(p.x - g.start.x, p.y - g.start.y) < DRAG_THRESHOLD;
      const frame = Object.values(elements)
        .filter((el) => el.type === "frame" && contains(el, toWorld(p, viewport)))
        .sort((a, b) => b.z - a.z)[0];
      if (still && frame) select(event.shiftKey ? [...getState().selection, frame.id] : [frame.id]);
    }
    if (completed && g?.kind === "press" && !event.shiftKey) {
      const { id } = g.hit;
      const { hit } = g;
      const follow = hit.type === "link" && (event.ctrlKey || event.metaKey);
      const action = follow ? () => openLink(hit.url) : cardAction(hit, toWorld(p, viewport));
      if (action) {
        select([id]);
        finishGesture();
        return action();
      }
      const now = performance.now();
      const doubled = lastTap.current.id === id && now - lastTap.current.time < 400;
      lastTap.current = { id, time: now };
      const tappedAgain = event.pointerType === "touch" && g.wasSelected;
      if (doubled || tappedAgain) openOrEdit(id);
      if (getState().editingId !== id) select(withGroups([id], elements));
    }
    finishGesture(!completed);
  }

  function onContextMenu(event: ReactMouseEvent) {
    if (isUi(event.target)) return;
    event.preventDefault();
    // A long press ends whatever the finger was doing.
    finishGesture(true);
    pointers.current.clear();
    const p = { x: event.clientX, y: event.clientY };
    lastPointer.current = p;
    const hit = hitAt(p, false);
    if (!hit) select([]);
    else if (!getState().selection.includes(hit.id)) select(withGroups([hit.id], getState().elements));
    useStore.setState({ menu: p, tool: "select" });
  }

  const cursor = panning
    ? "cursor-grabbing"
    : space
      ? "cursor-grab"
      : tool === "text"
        ? "cursor-text"
        : erasing
          ? "cursor-cell"
          : PLACE_TOOLS.includes(tool) || isDrawingTool(tool)
            ? "cursor-crosshair"
            : overButton
              ? "cursor-pointer"
              : "cursor-default";

  return (
    <div
      ref={root}
      data-testid="canvas"
      role="application"
      aria-label="Canvas"
      className={`fixed inset-0 touch-none overflow-hidden bg-canvas ${cursor}`}
      style={grid}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      // Focus is handled above. The default would take it from a note that was just opened.
      onMouseDown={(event) => !isUi(event.target) && event.preventDefault()}
      onContextMenu={onContextMenu}
    >
      {/* Videos and animated images play below the canvas and show through openings in it. */}
      <LiveMediaLayer />
      <CanvasStage />
      {isEmpty && tool === "select" && <EmptyHint />}
      <VideoControls />
      <LinkPlayer />
      <TextEditor />
      <SelectionFrame />
      <Guides />
      {box && (
        <div
          data-testid="box"
          className="pointer-events-none absolute top-0 left-0 border border-mark/[0.16] bg-mark/[0.07]"
          style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.width, height: box.height }}
        />
      )}
      {dropping && (
        <div className="pointer-events-none absolute inset-2 z-40 animate-fade rounded-[14px] border-[1.5px] border-dashed border-mark/25 bg-mark/[0.025]" />
      )}
    </div>
  );
}

/** Dots that move and grow with the canvas. Far out, only some of them are shown. */
function useGrid(): CSSProperties | undefined {
  const show = useStore((s) => s.settings.grid);
  const { x, y, zoom } = useStore((s) => s.viewport);
  if (!show) return;
  let step = 24 * zoom;
  while (step < 18) step *= 2;
  const dot = "color-mix(in srgb, var(--color-mark) 17%, transparent)";
  return {
    backgroundImage: `radial-gradient(circle, ${dot} 1px, transparent 1.4px)`,
    backgroundSize: `${step}px ${step}px`,
    backgroundPosition: `${x - step / 2}px ${y - step / 2}px`,
  };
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
        <p className="text-[calc(15px*var(--text))] font-medium text-mark/60">
          <span className="pointer-coarse:hidden">Drop images or videos anywhere</span>
          <span className="hidden pointer-coarse:inline">Add a note, image or video</span>
        </p>
        <p className="mt-1.5 text-mark/45">Everything is stored on this device.</p>
      </div>
    </div>
  );
}
