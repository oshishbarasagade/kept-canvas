import { create } from "zustand";
import {
  boundsOf,
  centerOf,
  fitRect,
  type Guide,
  intersects,
  visibleWorld,
  zoomAt,
} from "./geometry";
import { columnChanges } from "./columns";
import { followChanges } from "./connect";
import { clock, today } from "./dates";
import type { SaveStatus } from "./saver";
import {
  type Appearance,
  type CanvasElement,
  type CanvasInfo,
  type Changes,
  type ColoredType,
  DEFAULT_SETTINGS,
  type Color,
  type Point,
  type Settings,
  type Size,
  type ShapeKind,
  START_VIEW,
  UNSORTED_ID,
  type Viewport,
} from "./types";

export const TOOLS = [
  "select", "note", "text", "todo", "table", "image", "video", "audio",
  "shape", "arrow", "draw", "frame", "board", "link", "screenshot", "emoji",
  "kanban", "countdown", "money", "plan", "voice", "pdf",
] as const;
export type Tool = (typeof TOOLS)[number];

/** The variant each tool was last used with. */
export type ToolOptions = { shape: ShapeKind; arrow: "arrow" | "curve" | "line"; draw: "pencil" | "eraser" };
/** Tools that draw lines, and the widths they offer. */
export type LineTool = "shape" | "arrow" | "draw";
export const LINE_WIDTHS = [2, 4, 8] as const;

export type Toast = {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
  /** The action would undo later work, so the message goes away with the next change. */
  untilChange?: boolean;
};

/** With `trash`, items that this step removes, in either direction, go to the trash. */
export type HistoryEntry = {
  before: Changes;
  after: Changes;
  trash?: boolean;
  /** What the step changes in the "Unsorted" panel. */
  unsorted?: { before: Changes; after: Changes };
};
const HISTORY_LIMIT = 100;

export type FolderState = {
  name: string;
  status: "syncing" | "synced" | "paused" | "conflict" | "error";
  syncedAt?: number;
  message?: string;
};

/** What the import dialog is about: a ZIP file, or the contents of a folder. */
export type ImportSource =
  | { kind: "file"; file: File }
  | { kind: "folder"; handle: FileSystemDirectoryHandle };

type State = {
  ready: boolean;
  canvases: CanvasInfo[];
  /** The open canvas. `elements` holds only its items. */
  canvasId: string;
  elements: Record<string, CanvasElement>;
  /** Items that wait in the side panel for a place on a canvas. */
  unsorted: Record<string, CanvasElement>;
  unsortedOpen: boolean;
  /** Items being dragged would go to that panel if they were let go now. */
  overUnsorted: boolean;
  selection: string[];
  /** Note or text being typed in. */
  editingId: string | null;
  /** The one video that may play sound. */
  soundId: string | null;
  /** Videos that are playing at the moment. */
  playing: Record<string, boolean>;
  audio: { id: string; playing: boolean; time: number; duration: number } | null;
  /** The loaded font. Follows the setting as soon as the font file is there. */
  shownFont: Appearance["font"];
  /** The item an arrow would stick to if it were let go now. */
  targetId: string | null;
  /** The link being added or changed. */
  /** Where the menu of a right click is open. */
  menu: Point | null;
  /** The canvas card being added. */
  boarding: { at: Point } | null;
  /** The to-do list whose dates are being set. */
  dating: { id: string; index: number } | null;
  /** The countdown being added or changed. */
  counting: { id?: string; at: Point } | null;
  /** The money card that is open. */
  moneyId: string | null;
  /** The card with habits and goals that is open. */
  planId: string | null;
  /** The image being cropped. */
  photoId: string | null;
  /** The part of a note that a link to another item goes into. */
  pointing: { id: string; start: number; end: number } | null;
  /** The canvases the user came through, for the way back. */
  trail: string[];
  /** The current day. */
  today: string;
  /** The current time, such as "17:30". */
  clock: string;
  linking: { id?: string; at: Point; field?: "title" | "caption" } | null;
  tool: Tool;
  options: ToolOptions;
  /** Colour for new items, per tool. */
  colors: Partial<Record<ColoredType, Color>>;
  /** Line width for new items, per tool. */
  widths: Partial<Record<LineTool, number>>;
  /** The link whose video is playing. */
  playerId: string | null;
  dialog: "search" | "shortcuts" | "settings" | "trash" | "labels" | "upcoming" | null;
  importing: ImportSource | null;
  folder: FolderState | null;
  /** True while items are dragged or resized, or a selection box is drawn. */
  moving: boolean;
  /** Lines that show what a moving item is aligned with. */
  guides: Guide[];
  viewport: Viewport;
  screen: Size;
  settings: Omit<Settings, "currentCanvasId">;
  saveStatus: SaveStatus;
  past: HistoryEntry[];
  future: HistoryEntry[];
  toasts: Toast[];
};

const { currentCanvasId: _, ...initialSettings } = DEFAULT_SETTINGS;

export const initialState: State = {
  ready: false,
  canvases: [],
  canvasId: "",
  elements: {},
  unsorted: {},
  unsortedOpen: false,
  overUnsorted: false,
  selection: [],
  editingId: null,
  soundId: null,
  playing: {},
  audio: null,
  shownFont: DEFAULT_SETTINGS.font,
  targetId: null,
  menu: null,
  linking: null,
  boarding: null,
  dating: null,
  counting: null,
  moneyId: null,
  planId: null,
  photoId: null,
  pointing: null,
  trail: [],
  today: today(),
  clock: clock(),
  tool: "select",
  options: { shape: "rect", arrow: "arrow", draw: "pencil" },
  colors: {},
  widths: {},
  playerId: null,
  dialog: null,
  importing: null,
  folder: null,
  moving: false,
  guides: [],
  viewport: START_VIEW,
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
  unsorted?: (changes: Changes) => void;
  /** Called right before items are removed that should be recoverable. */
  trash?: (elements: CanvasElement[]) => void;
  settings: (patch: Partial<Settings>) => void;
  view: (viewport: Viewport) => void;
};
const nowhere: Persist = { elements: () => {}, settings: () => {}, view: () => {} };
let persist = nowhere;
export const connectPersistence = (p: Persist) => {
  persist = p;
};
export const disconnectPersistence = () => connectPersistence(nowhere);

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
    const toasts = s.toasts.some((t) => t.untilChange)
      ? s.toasts.filter((t) => !t.untilChange)
      : s.toasts;
    return { elements, selection, toasts, editingId: alive(s.editingId), soundId: alive(s.soundId) };
  });
}

/** Updates elements without an undo step, e.g. for every frame of a drag. */
export function updateLive(direct: Changes) {
  const changes = followChanges(getState().elements, direct);
  applyToStore(changes);
  persist.elements(changes, false);
}

/** Changes the "Unsorted" panel. This is saved together with the next change of the canvas. */
export function updateUnsorted(changes: Changes) {
  set((s) => {
    const unsorted = { ...s.unsorted };
    for (const id in changes) {
      const el = changes[id];
      if (el) unsorted[id] = el;
      else delete unsorted[id];
    }
    return { unsorted };
  });
  persist.unsorted?.(changes);
}

/** Copies of `els` for the "Unsorted" panel, on top of what is there. */
export function toUnsorted(els: CanvasElement[]): CanvasElement[] {
  const there = Object.values(getState().unsorted);
  let z = there.reduce((max, el) => Math.max(max, el.z), 0);
  let y = there.reduce((min, el) => Math.min(min, el.y), 0);
  return els.map((el) => {
    // The panel ignores the position, but other programs show these items like a canvas.
    y -= el.height + 24;
    const { group: _, ...single } = el;
    return { ...single, id: crypto.randomUUID(), canvasId: UNSORTED_ID, x: 0, y, z: ++z };
  });
}

export const nameOfCanvas = (id: string) =>
  id === UNSORTED_ID ? "Unsorted" : getState().canvases.find((c) => c.id === id)?.name;

/** Puts the contents of columns in order. Returns how the other items it moved were before. */
function tidyColumns(known: Changes): Changes {
  const { elements } = getState();
  const changes = followChanges(elements, columnChanges(elements, fitItems));
  if (!Object.keys(changes).length) return {};
  applyToStore(changes);
  persist.elements(changes, false);
  return Object.fromEntries(Object.keys(changes).filter((id) => !(id in known)).map((id) => [id, elements[id] ?? null]));
}

/** Records an undo step that leads from `before` to the current state. */
export function recordHistory(start: Changes, trash = false, unsorted?: HistoryEntry["unsorted"]) {
  const before = { ...start, ...tidyColumns(start) };
  const { elements } = getState();
  const entry: HistoryEntry = { before: {}, after: {}, ...(trash && { trash }), ...(unsorted && { unsorted }) };
  for (const id in before) {
    const now = elements[id] ?? null;
    if (sameElement(before[id], now)) continue;
    entry.before[id] = before[id] ?? null;
    entry.after[id] = now;
  }
  if (!Object.keys(entry.after).length) return;
  set((s) => ({ past: [...s.past, entry].slice(-HISTORY_LIMIT), future: [] }));
}

/**
 * Changes an item without an undo step of its own, for things that arrive later, such as previews.
 * Earlier steps get the change too, so that undo doesn't take it away again.
 */
export function amend(id: string, change: (el: CanvasElement) => CanvasElement) {
  const el = getState().elements[id];
  if (!el) return;
  updateLive({ [id]: change(el) });
  const patch = (changes: Changes) => (changes[id] ? { ...changes, [id]: change(changes[id]) } : changes);
  const steps = (list: HistoryEntry[]) =>
    list.map((step) => ({ ...step, before: patch(step.before), after: patch(step.after) }));
  set((s) => ({ past: steps(s.past), future: steps(s.future) }));
}

type CommitOptions = {
  /** Skips saving, for data already written. */
  stored?: boolean;
  immediate?: boolean;
  trash?: boolean;
  /** Changes of the "Unsorted" panel that belong to the same step. */
  unsorted?: Changes;
};

/** Applies a finished change as one undo step. */
export function commit(direct: Changes, { stored = false, immediate = false, trash = false, unsorted }: CommitOptions = {}) {
  const { elements } = getState();
  const changes = followChanges(elements, direct);
  const before: Changes = {};
  for (const id in changes) before[id] = elements[id] ?? null;
  if (trash) toTrash(changes);
  const panel = unsorted && {
    before: Object.fromEntries(Object.keys(unsorted).map((id) => [id, getState().unsorted[id] ?? null])),
    after: unsorted,
  };
  // First, so that both changes are written in one transaction.
  if (unsorted) updateUnsorted(unsorted);
  applyToStore(changes);
  if (!stored) persist.elements(changes, immediate);
  recordHistory(before, trash, panel);
}

function toTrash(changes: Changes) {
  const { elements } = getState();
  const removed = Object.keys(changes).flatMap((id) => (changes[id] ? [] : (elements[id] ?? [])));
  if (removed.length) persist.trash?.(removed);
}

function updateNow(direct: Changes, trash = false, unsorted?: Changes) {
  const changes = followChanges(getState().elements, direct);
  if (trash) toTrash(changes);
  if (unsorted) updateUnsorted(unsorted);
  applyToStore(changes);
  persist.elements(changes, true);
}

export function undo() {
  endEdit();
  const entry = getState().past.at(-1);
  if (!entry) return;
  updateNow(entry.before, entry.trash, entry.unsorted?.before);
  set((s) => ({ past: s.past.slice(0, -1), future: [...s.future, entry] }));
}

export function redo() {
  endEdit();
  const entry = getState().future.at(-1);
  if (!entry) return;
  updateNow(entry.after, entry.trash, entry.unsorted?.after);
  set((s) => ({ past: [...s.past, entry], future: s.future.slice(0, -1) }));
}

export const clearHistory = () => set({ past: [], future: [] });

export const select = (selection: string[]) => set({ selection });
export function setDialog(dialog: State["dialog"]) {
  endEdit();
  set({ dialog });
}

/** The colour chosen for a tool, in the form items store it. */
export function toolColor(type: ColoredType): { color?: Color } {
  const color = getState().colors[type];
  return color && color !== "paper" ? { color } : {};
}

/** The line width chosen for a tool. */
export const toolWidth = (tool: LineTool) => getState().widths[tool] ?? LINE_WIDTHS[0];

export const setTool = (tool: Tool) => set({ tool });

export const topZ = () =>
  Object.values(getState().elements).reduce((max, el) => Math.max(max, el.z), 0);

export function deleteSelection() {
  const { selection, elements } = getState();
  if (!selection.length) return;
  const free = selection.filter((id) => !elements[id]?.locked);
  if (free.length < selection.length) toast("Locked items stay. Unlock them to delete them.");
  if (free.length) commit(Object.fromEntries(free.map((id) => [id, null])), { immediate: true, trash: true });
}

/** Set by the module that measures text, which itself needs the store. */
let fitItems = (el: CanvasElement) => el;
export const connectMeasure = (fit: typeof fitItems) => {
  fitItems = fit;
};

// Text editing. One session, from focus to blur, is one undo step.
let editOrigin: CanvasElement | null = null;

export function beginEdit(id: string) {
  endEdit();
  const el = getState().elements[id];
  if (el?.locked) return;
  if (el?.type === "link") return set({ linking: { id, at: el } });
  if (el?.type === "countdown") return set({ counting: { id, at: el } });
  if (el?.type === "money") return set({ moneyId: id });
  if (el?.type === "plan") return set({ planId: id });
  if (el?.type === "image" && !el.animated) return set({ photoId: id });
  if (!el || !["note", "text", "frame", "todo", "table", "arrow"].includes(el.type)) return;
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
  if (el?.type === "todo") {
    const items = el.items.filter((item) => item.text.trim());
    if (!items.length) updateLive({ [editingId]: null });
    else if (items.length < el.items.length) updateLive({ [editingId]: fitItems({ ...el, items }) });
  }
  recordHistory(before);
}

// View
let animation = 0;

export const stopAnimation = () => cancelAnimationFrame(animation);

export function setViewport(viewport: Viewport) {
  cancelAnimationFrame(animation);
  set({ viewport });
  persist.view(viewport);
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

/** Shows everything on the canvas, or the selection if there is one. */
export function zoomToFit() {
  const { elements, selection, screen } = getState();
  const selected = selection.flatMap((id) => elements[id] ?? []);
  const bounds = boundsOf(selected.length ? selected : Object.values(elements));
  if (!bounds) return;
  // Stay clear of the toolbar on the left and the bar at the top.
  const inset = { left: 72, top: 44 };
  const free = { width: screen.width - inset.left, height: screen.height - inset.top };
  const view = fitRect(bounds, free);
  animateViewport({ ...view, x: view.x + inset.left, y: view.y + inset.top }, 280);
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
  dropStaleToasts();
  set((s) => ({ settings: { ...s.settings, ...patch } }));
  persist.settings(patch);
}

let toastId = 0;

export function toast(
  message: string,
  action?: Toast["action"],
  { duration = action ? 12_000 : 5000, untilChange = false } = {},
): number {
  const id = ++toastId;
  // Only the latest three stay, so a bad batch of files never covers the canvas.
  set((s) => ({ toasts: [...s.toasts.filter((t) => t.message !== message), { id, message, action, untilChange }].slice(-3) }));
  setTimeout(() => dismissToast(id), duration);
  return id;
}

/** Withdraws offers to undo that would also undo what the user did since. */
export const dropStaleToasts = () =>
  set((s) => ({ toasts: s.toasts.filter((t) => !t.untilChange) }));

export const dismissToast = (id: number) =>
  set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
