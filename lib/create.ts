import { connectTarget, withEnds } from "./connect";
import { fromPoints, simplify } from "./draw";
import { touches } from "./hit";
import { getState, recordHistory, select, setTool, toolColor, toolWidth, topZ, updateLive, useStore } from "./store";
import type { ArrowElement, CanvasElement, Changes, DrawElement, FrameElement, Point, ShapeElement } from "./types";

/** An item being drawn with the pointer, from pressing to letting go. */
export type Creation = {
  move: (points: Point[], even: boolean) => void;
  end: (cancelled: boolean) => void;
};

const all = () => Object.values(getState().elements);
const screenSize = (pixels: number) => pixels / getState().viewport.zoom;

/** Makes the new item one undo step and selects it. */
function finish(id: string) {
  recordHistory({ [id]: null });
  select([id]);
  setTool("select");
}

/** Shapes and frames are pulled open. A simple click gives them a standard size. */
function createBox(base: ShapeElement | FrameElement, start: Point, standard: { width: number; height: number }): Creation {
  let el: ShapeElement | FrameElement = base;
  return {
    move(points, even) {
      const p = points.at(-1)!;
      let width = Math.abs(p.x - start.x);
      let height = Math.abs(p.y - start.y);
      if (even) width = height = Math.max(width, height);
      const x = p.x < start.x ? start.x - width : start.x;
      const y = p.y < start.y ? start.y - height : start.y;
      el = { ...el, x, y, width: Math.max(width, 1), height: Math.max(height, 1) };
      updateLive({ [el.id]: el });
    },
    end(cancelled) {
      if (cancelled) return updateLive({ [el.id]: null });
      if (Math.max(el.width, el.height) < screenSize(8)) {
        const { width, height } = standard;
        updateLive({ [el.id]: { ...el, x: start.x - width / 2, y: start.y - height / 2, width, height } });
      }
      finish(el.id);
    },
  };
}

function createArrow(base: Omit<ArrowElement, "start" | "end">, start: Point): Creation {
  const from = connectTarget(all(), start);
  let el = withEnds({ ...base, start, end: start, ...(from && { startId: from.id }) }, start, start);
  return {
    move(points, even) {
      let p = points.at(-1)!;
      if (even) {
        // Steps of 45 degrees.
        const length = Math.hypot(p.x - start.x, p.y - start.y);
        const angle = Math.round(Math.atan2(p.y - start.y, p.x - start.x) / (Math.PI / 4)) * (Math.PI / 4);
        p = { x: start.x + length * Math.cos(angle), y: start.y + length * Math.sin(angle) };
      }
      const to = connectTarget(all(), p);
      const { endId: _, ...open } = el;
      const target = to && to.id !== from?.id ? to.id : null;
      el = withEnds({ ...open, ...(target && { endId: target }) }, start, p);
      updateLive({ [el.id]: el });
      useStore.setState({ targetId: target });
    },
    end(cancelled) {
      useStore.setState({ targetId: null });
      const drawn = getState().elements[el.id];
      if (!drawn) return;
      const tooShort = Math.hypot(el.end.x - start.x, el.end.y - start.y) < screenSize(8);
      if (cancelled || tooShort) return updateLive({ [el.id]: null });
      finish(el.id);
    },
  };
}

function createDrawing(base: Omit<DrawElement, "x" | "y" | "width" | "height" | "points">, start: Point): Creation {
  const line: Point[] = [start, start];
  const show = (points: Point[]) => updateLive({ [base.id]: { ...base, ...fromPoints(points) } });
  show(line);
  return {
    move(points) {
      for (const p of points) {
        const last = line.at(-1)!;
        if (Math.hypot(p.x - last.x, p.y - last.y) > screenSize(1)) line.push(p);
      }
      show(line);
    },
    end(cancelled) {
      if (cancelled) return updateLive({ [base.id]: null });
      show(simplify(line, screenSize(0.6)));
      // The pencil stays in hand for the next stroke.
      recordHistory({ [base.id]: null });
    },
  };
}

/** Removes every drawn line it touches. One sweep is one undo step. */
function createEraser(start: Point): Creation {
  const erased: Changes = {};
  const erase = (points: Point[]) => {
    const hits = all().filter(
      (el) => el.type === "draw" && !el.locked && points.some((p) => touches(el, p, screenSize(8))),
    );
    if (!hits.length) return;
    for (const el of hits) erased[el.id] = el;
    updateLive(Object.fromEntries(hits.map((el) => [el.id, null])));
  };
  erase([start]);
  return {
    move: erase,
    end: (cancelled) => (cancelled ? updateLive(erased) : recordHistory(erased)),
  };
}

export type DrawingTool = "shape" | "arrow" | "draw" | "frame";
export const isDrawingTool = (tool: string): tool is DrawingTool =>
  ["shape", "arrow", "draw", "frame"].includes(tool);

const lineWidth = (tool: "shape" | "arrow") => (toolWidth(tool) === 2 ? {} : { stroke: toolWidth(tool) });

export function beginCreation(tool: DrawingTool, start: Point): Creation {
  const { canvasId, options } = getState();
  const base = { id: crypto.randomUUID() as string, canvasId, ...start, width: 1, height: 1, z: topZ() + 1 };
  select([]);
  if (tool === "shape") {
    return createBox({ ...base, type: "shape", kind: options.shape, ...toolColor(tool), ...lineWidth(tool) }, start, { width: 180, height: 120 });
  }
  if (tool === "frame") {
    // Frames go to the back, so that they never cover what they are put around.
    const z = all().reduce((min: number, el: CanvasElement) => Math.min(min, el.z), 1) - 1;
    return createBox({ ...base, z, type: "frame", title: "Frame", ...toolColor(tool) }, start, { width: 480, height: 320 });
  }
  if (tool === "arrow") return createArrow({ ...base, type: "arrow", head: options.arrow !== "line", ...(options.arrow === "curve" && { bend: 0.25 }), ...toolColor(tool), ...lineWidth(tool) }, start);
  if (options.draw === "eraser") return createEraser(start);
  const { id, z } = base;
  return createDrawing({ id, canvasId, z, type: "draw", stroke: screenSize(toolWidth(tool) * 1.5), ...toolColor(tool) }, start);
}
