import { create } from "zustand";
import { boundsOf, centerOf, fitRect, intersects, visibleWorld, zoomAt } from "./geometry";
import type { SaveStatus } from "./saver";
import {
  type CanvasElement,
  type Changes,
  DEFAULT_SETTINGS,
  type Point,
  type Settings,
  type Size,
  type Viewport,
} from "./types";

export type Tool = "select" | "note" | "text" | "image" | "video";
export type Toast = { id: number; message: string; action?: { label: string; run: () => void } };

type HistoryEntry = { before: Changes; after: Changes };
const HISTORY_LIMIT = 100;

type State = {
  ready: boolean;
  elements: Record<string, CanvasElement>;
  selection: string[];
  /** Note or text being typed in. */
  editingId: string | null;
  /** The one video that may play sound. */
  soundId: string | null;
  tool: Tool;
  /** True while something is being dragged or resized. */
  moving: boolean;
  viewport: Viewport;
  screen: Size;
  settings: Omit<Settings, "viewport">;
  saveStatus: SaveStatus;
  past: HistoryEntry[];
  future: HistoryEntry[];
  toasts: Toast[];
};

const { viewport: initialViewport, ...initialSettings } = DEFAULT_SETTINGS;

export const initialState: State = {
  ready: false,
  elements: {},
  selection: [],
  editingId: null,
  soundId: null,
  tool: "select",
  moving: false,
  viewport: initialViewport,
  screen: { width: 0, height: 0 },
  settings: initialSettings,
  saveStatus: "saved",
  past: [],
  future: [],
  toasts: [],
};

export const useStore = create<State>()(() => initialState);
export const getState = useStore.getState;
const set = useStore.setState;

/** Connected at startup. Keeps the store free of database code. */
type Persist = {
  elements: (changes: Changes, immediate: boolean) => void;
  settings: (patch: Partial<Settings>, quiet: boolean) => void;
};
let persist: Persist = { elements: () => {}, settings: () => {} };
export const connectPersistence = (p: Persist) => {
  persist = p;
};

const sameElement = (a: CanvasElement | null | undefined, b: CanvasElement | null | undefined) =>
  a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b));

function applyToStore(changes: Changes) {
  set((s) => {
    const elements = { ...s.elements };
    for (const id in changes) {
      const el = changes[id];
      if (el) elements[id] = el;
      else delete elements[id];
    }
    const alive = (id: string | null) => (id && elements[id] ? id : null);
    const selection = s.selection.every((id) => elements[id])
      ? s.selection
      : s.selection.filter((id) => elements[id]);
    return { elements, selection, editingId: alive(s.editingId), soundId: alive(s.soundId) };
  });
}

/** Updates elements without an undo step, e.g. for every frame of a drag. */
export function updateLive(changes: Changes) {
  applyToStore(changes);
  persist.elements(changes, false);
}

/** Records an undo step that leads from `before` to the current state. */
export function recordHistory(before: Changes) {
  const { elements } = getState();
  const entry: HistoryEntry = { before: {}, after: {} };
  for (const id in before) {
    const now = elements[id] ?? null;
    if (sameElement(before[id], now)) continue;
    entry.before[id] = before[id] ?? null;
    entry.after[id] = now;
  }
  if (!Object.keys(entry.after).length) return;
  set((s) => ({ past: [...s.past, entry].slice(-HISTORY_LIMIT), future: [] }));
}

/** Applies a finished change as one undo step. `stored` skips saving for data already written. */
export function commit(changes: Changes, { stored = false, immediate = false } = {}) {
  const { elements } = getState();
  const before: Changes = {};
  for (const id in changes) before[id] = elements[id] ?? null;
  applyToStore(changes);
  if (!stored) persist.elements(changes, immediate);
  recordHistory(before);
}

export function undo() {
  endEdit();
  const entry = getState().past.at(-1);
  if (!entry) return;
  applyToStore(entry.before);
  persist.elements(entry.before, true);
  set((s) => ({ past: s.past.slice(0, -1), future: [...s.future, entry] }));
}

export function redo() {
  endEdit();
  const entry = getState().future.at(-1);
  if (!entry) return;
  applyToStore(entry.after);
  persist.elements(entry.after, true);
  set((s) => ({ past: [...s.past, entry], future: s.future.slice(0, -1) }));
}

export const clearHistory = () => set({ past: [], future: [] });

export const select = (selection: string[]) => set({ selection });
export const setTool = (tool: Tool) => set({ tool });

export const topZ = () =>
  Object.values(getState().elements).reduce((max, el) => Math.max(max, el.z), 0);

export function deleteSelection() {
  const { selection } = getState();
  if (!selection.length) return;
  commit(Object.fromEntries(selection.map((id) => [id, null])), { immediate: true });
}

// Text editing. One session, from focus to blur, is one undo step.
let editOrigin: CanvasElement | null = null;

export function beginEdit(id: string) {
  endEdit();
  const el = getState().elements[id];
  if (el?.type !== "note" && el?.type !== "text") return;
  editOrigin = el;
  set({ editingId: id, selection: [id], tool: "select" });
}

/** Adds a note or text and starts typing. Creating and typing become one undo step. */
export function createAndEdit(el: CanvasElement) {
  endEdit();
  updateLive({ [el.id]: el });
  editOrigin = null;
  set({ editingId: el.id, selection: [el.id], tool: "select" });
}

export function endEdit() {
  const { editingId, elements } = getState();
  if (!editingId) return;
  const el = elements[editingId];
  const before = { [editingId]: editOrigin };
  editOrigin = null;
  set({ editingId: null });
  // Text without characters would be invisible, so it is removed.
  if (el?.type === "text" && !el.text.trim()) updateLive({ [editingId]: null });
  recordHistory(before);
}

// View
let animation = 0;

export function setViewport(viewport: Viewport) {
  cancelAnimationFrame(animation);
  set({ viewport });
  persist.settings({ viewport }, true);
}

export function animateViewport(target: Viewport, duration = 180) {
  const from = getState().viewport;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setViewport(target);
  cancelAnimationFrame(animation);
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    if (t === 1) return setViewport(target);
    const e = 1 - (1 - t) ** 3;
    const mix = (a: number, b: number) => a + (b - a) * e;
    set({
      viewport: {
        x: mix(from.x, target.x),
        y: mix(from.y, target.y),
        zoom: mix(from.zoom, target.zoom),
      },
    });
    animation = requestAnimationFrame(step);
  };
  animation = requestAnimationFrame(step);
}

export const screenCenter = (): Point => {
  const { screen } = getState();
  return { x: screen.width / 2, y: screen.height / 2 };
};

const ZOOM_STEPS = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

export function zoomStep(direction: 1 | -1) {
  const { viewport } = getState();
  const next =
    direction > 0
      ? ZOOM_STEPS.find((z) => z > viewport.zoom * 1.01)
      : ZOOM_STEPS.findLast((z) => z < viewport.zoom * 0.99);
  if (next) animateViewport(zoomAt(viewport, screenCenter(), next));
}

/** Back to 100%. If that shows only empty space, also returns to the content. */
export function resetZoom() {
  const { viewport, screen, elements } = getState();
  const all = Object.values(elements);
  let target = zoomAt(viewport, screenCenter(), 1);
  const view = visibleWorld(target, screen);
  const bounds = boundsOf(all);
  if (bounds && !all.some((el) => intersects(el, view))) {
    const c = centerOf(bounds);
    target = { zoom: 1, x: screen.width / 2 - c.x, y: screen.height / 2 - c.y };
  }
  animateViewport(target, 240);
}

/** Moves the view to `els` unless part of them is already visible. */
export function reveal(els: CanvasElement[]) {
  const { viewport, screen } = getState();
  const view = visibleWorld(viewport, screen);
  const bounds = boundsOf(els);
  if (bounds && !els.some((el) => intersects(el, view))) {
    animateViewport(fitRect(bounds, screen), 320);
  }
}

// Settings and messages
export function updateSettings(patch: Partial<State["settings"]>) {
  set((s) => ({ settings: { ...s.settings, ...patch } }));
  persist.settings(patch, false);
}

let toastId = 0;

export function toast(message: string, action?: Toast["action"], duration = action ? 12_000 : 5000) {
  const id = ++toastId;
  // Only the latest three stay, so a bad batch of files never covers the canvas.
  set((s) => ({ toasts: [...s.toasts.filter((t) => t.message !== message), { id, message, action }].slice(-3) }));
  setTimeout(() => dismissToast(id), duration);
}

export const dismissToast = (id: number) =>
  set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
