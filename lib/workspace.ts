import { today } from "./dates";
import { tick } from "./todo";
import { type Backup, backupFileName, createBackup, type RestoreMode, restoreBackup } from "./backup";
import {
  db,
  isQuotaError,
  loadElements,
  loadWorkspace,
  newCanvas,
  purgeUnusedAssets,
  saveMedia,
} from "./db";
import { followChanges } from "./connect";
import { AUDIO } from "./media";
import { BOARD, fit } from "./measure";
import { centerOf, fitRect, layoutAround, toWorld } from "./geometry";
import { EXTENSIONS, initialSize, MediaError, readMedia } from "./media";
import { editedFile } from "./photo";
import { createSaver } from "./saver";
import {
  animateViewport,
  beginEdit,
  clearHistory,
  commit,
  connectPersistence,
  disconnectPersistence,
  dropStaleToasts,
  endEdit,
  getState,
  type HistoryEntry,
  reveal,
  screenCenter,
  select,
  stopAnimation,
  toast,
  toolColor,
  topZ,
  toUnsorted,
  updateUnsorted,
  useStore,
} from "./store";
import {
  type CanvasElement,
  type CanvasInfo,
  DEFAULT_CANVAS_NAME,
  type Asset,
  type AudioElement,
  canKeep,
  type Changes,
  isFile,
  type MediaElement,
  type NoteElement,
  type NoteLink,
  textOf,
  type TrashRow,
  type Point,
  UNSORTED_CANVAS,
  UNSORTED_ID, type TodoElement, type TodoItem,
} from "./types";

const FULL = "Your browser’s storage is full. Delete some media, empty the trash and try again.";

let lastError: unknown;

export const saver = createSaver({
  db,
  onStatus(status, error) {
    const before = getState().saveStatus;
    useStore.setState({ saveStatus: status });
    if (status !== "error" || error === undefined) return;
    lastError = error;
    if (before !== "error") {
      toast(
        isQuotaError(error) ? FULL : "Your latest changes couldn’t be saved. Retrying…",
        { label: "Retry now", run: () => void retrySave() },
      );
    }
  },
});

export async function retrySave() {
  if (isQuotaError(lastError)) {
    // Deleted media is only kept for undo. Let go of it to make room.
    clearHistory();
    histories.clear();
    await purgeUnusedAssets(db).catch(() => {});
  }
  return saver.flush();
}

type History = { past: HistoryEntry[]; future: HistoryEntry[] };

/** Undo steps of the canvases that are not open. */
const histories = new Map<string, History>();

function show(canvas: CanvasInfo, elements: CanvasElement[]) {
  stopAnimation();
  useStore.setState({
    canvasId: canvas.id,
    viewport: canvas.viewport,
    elements: Object.fromEntries(elements.map((el) => [el.id, fit(el)])),
    selection: [],
    soundId: null,
    playerId: null,
    tool: "select",
    ...(histories.get(canvas.id) ?? { past: [], future: [] }),
  });
}

/** Shows the workspace as it is in the database. */
async function reload() {
  const { canvas, canvases, elements, unsorted, settings } = await loadWorkspace(db);
  const { currentCanvasId: _, ...rest } = settings;
  show(canvas, elements);
  useStore.setState({
    ready: true,
    canvases,
    settings: rest,
    unsorted: Object.fromEntries(unsorted.map((el) => [el.id, fit(el)])),
  });
}

export async function openWorkspace() {
  await reload();
  connectPersistence({
    elements: (changes, immediate) => saver.queue(changes, immediate),
    trash: (elements) => saver.queueTrash(elements),
    unsorted(changes) {
      saver.queueCanvas(UNSORTED_CANVAS, true);
      saver.queue(changes);
    },
    settings: (patch) => saver.queueSettings(patch),
    view(viewport) {
      const { canvases, canvasId } = getState();
      const canvas = canvases.find((c) => c.id === canvasId);
      if (canvas) saver.queueCanvas({ ...canvas, viewport }, true);
    },
  });
  // Safe here: a fresh start has no undo history that could need old media.
  void purgeUnusedAssets(db).catch(() => {});
}

/** The list of canvases, including the current view of the open one. */
const currentCanvases = () => {
  const { canvases, canvasId, viewport } = getState();
  return canvases.map((c) => (c.id === canvasId ? { ...c, viewport } : c));
};

/** Finishes and stores all changes. Without that, the open canvas must not be left. */
async function settle(): Promise<boolean> {
  endEdit();
  if (await saver.flush()) return true;
  toast("Your latest changes aren’t saved yet, so this has to wait.");
  return false;
}

let switching = 0;

export async function switchCanvas(id: string): Promise<boolean> {
  if (id === getState().canvasId) return true;
  const turn = ++switching;
  if (!(await settle())) return false;
  const elements = await loadElements(db, id);
  const canvases = currentCanvases();
  const target = canvases.find((c) => c.id === id);
  // A later click on another canvas wins.
  if (!target || turn !== switching) return false;
  const { canvasId, past, future } = getState();
  histories.set(canvasId, { past, future });
  useStore.setState({ canvases, trail: [] });
  show(target, elements);
  saver.queueSettings({ currentCanvasId: id }, true);
  return true;
}

/** A name that no canvas has yet. */
export function freeName() {
  const names = new Set(getState().canvases.map((c) => c.name));
  let name = DEFAULT_CANVAS_NAME;
  for (let n = 2; names.has(name); n++) name = `${DEFAULT_CANVAS_NAME} ${n}`;
  return name;
}

function addCanvas(name: string, delayed = false) {
  const canvas = newCanvas(name);
  dropStaleToasts();
  useStore.setState({ canvases: [...getState().canvases, canvas] });
  saver.queueCanvas(canvas, delayed);
  return canvas;
}

export async function createCanvas() {
  if (!(await settle())) return;
  await switchCanvas(addCanvas(freeName()).id);
}

/** Adds a card for a canvas, which is new unless `target` says otherwise. */
export function addBoard(at: Point, name: string, target?: string) {
  // The new canvas is saved together with its card.
  const id = target ?? addCanvas(name || freeName(), true).id;
  const { width, height } = BOARD;
  const place = { x: at.x - width / 2, y: at.y - height / 2, width, height, z: topZ() + 1 };
  const el: CanvasElement = { id: crypto.randomUUID(), canvasId: getState().canvasId, type: "board", ...place, target: id, ...toolColor("board") };
  commit({ [el.id]: el }, { immediate: true });
  select([el.id]);
}

/** Follows a card or a link to a canvas or to an item. The way back is remembered. */
export async function visit({ canvasId, itemId }: Omit<NoteLink, "name">) {
  const { canvasId: from, trail, canvases, elements, unsorted } = getState();
  if (itemId) {
    endEdit();
    await saver.flush();
    const el = elements[itemId] ?? unsorted[itemId] ?? (await db.elements.get(itemId));
    if (!el) return void toast("This item is no longer there.");
    await goToElement(el);
  } else {
    if (!canvases.some((c) => c.id === canvasId)) return void toast("This canvas was deleted.");
    await switchCanvas(canvasId);
  }
  if (getState().canvasId !== from) useStore.setState({ trail: [...trail, from] });
}

/** Follows a [[Name]] in a note. Names typed by hand can be those of canvases. */
export function followNoteLink(el: NoteElement, name: string) {
  const known = el.links?.find((link) => link.name === name);
  const canvas = getState().canvases.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  if (known) void visit(known);
  else if (canvas) void visit({ canvasId: canvas.id });
  else toast(`There is no canvas “${name}”.`);
}

/** The canvas a "back" leads to. */
export const cameFrom = ({ trail, canvases }: Pick<ReturnType<typeof getState>, "trail" | "canvases">) =>
  canvases.find((c) => c.id === trail.findLast((id) => canvases.some((other) => other.id === id)));

export async function goBack() {
  const { trail } = getState();
  const target = cameFrom(getState());
  if (target && (await switchCanvas(target.id))) useStore.setState({ trail: trail.slice(0, trail.lastIndexOf(target.id)) });
}

/** Starts typing in an item, or opens the canvas behind a card. */
export function openOrEdit(id: string) {
  const el = getState().elements[id];
  if (el?.type === "board") void visit({ canvasId: el.target });
  else beginEdit(id);
}

export function renameCanvas(id: string, name: string) {
  dropStaleToasts();
  const canvases = currentCanvases().map((c) => (c.id === id ? { ...c, name } : c));
  useStore.setState({ canvases });
  const renamed = canvases.find((c) => c.id === id);
  if (renamed) saver.queueCanvas(renamed);
}

export async function deleteCanvas(id: string) {
  const { canvases } = getState();
  if (canvases.length < 2 || !(await settle())) return;
  const index = canvases.findIndex((c) => c.id === id);
  dropStaleToasts();
  const next = canvases[index + 1] ?? canvases[index - 1];
  if (!next || (id === getState().canvasId && !(await switchCanvas(next.id)))) return;
  const canvas = getState().canvases.find((c) => c.id === id)!;
  try {
    const removed = await saver.track(() =>
      db.transaction("rw", db.canvases, db.elements, db.trash, async () => {
        const elements = await loadElements(db, id);
        const deletedAt = Date.now();
        await db.trash.bulkPut(elements.map((element) => ({ id: element.id, deletedAt, element })));
        await db.canvases.delete(id);
        await db.elements.bulkDelete(elements.map((el) => el.id));
        return elements;
      }),
    );
    useStore.setState((s) => ({ canvases: s.canvases.filter((c) => c.id !== id) }));
    toast(`Deleted “${canvas.name}”`, { label: "Undo", run: () => void restoreCanvas(canvas, removed) });
  } catch {
    toast(`“${canvas.name}” couldn’t be deleted.`);
  }
}

async function restoreCanvas(canvas: CanvasInfo, elements: CanvasElement[]) {
  try {
    await saver.track(() =>
      db.transaction("rw", db.canvases, db.elements, db.trash, async () => {
        await db.canvases.put(canvas);
        await db.trash.bulkDelete(elements.map((el) => el.id));
        await db.elements.bulkPut(elements);
      }),
    );
    useStore.setState((s) => ({
      canvases: [...s.canvases, canvas].sort((a, b) => a.createdAt - b.createdAt),
    }));
    await switchCanvas(canvas.id);
  } catch {
    toast(`“${canvas.name}” couldn’t be restored.`);
  }
}

/** Opens the canvas an item is on and brings the item to the middle of the screen. */
export async function goToElement(el: CanvasElement) {
  if (el.canvasId === UNSORTED_ID) {
    useStore.setState({ unsortedOpen: true });
    requestAnimationFrame(() => document.getElementById(`unsorted-${el.id}`)?.focus());
    return;
  }
  if (!(await switchCanvas(el.canvasId))) return;
  const current = getState().elements[el.id];
  if (!current) return;
  select([el.id]);
  const { screen, viewport } = getState();
  const fitted = fitRect(current, screen);
  const zoom = Math.min(fitted.zoom, Math.max(viewport.zoom, 0.6));
  const c = centerOf(current);
  animateViewport({ zoom, x: screen.width / 2 - c.x * zoom, y: screen.height / 2 - c.y * zoom }, 280);
}

export type Task = { el: TodoElement; index: number; item: TodoItem };

/** Every open task, of all canvases. */
export async function openTasks(): Promise<Task[]> {
  const { canvasId, elements } = getState();
  const others = await db.elements.where("canvasId").notEqual(canvasId).toArray();
  return [...Object.values(elements), ...others].flatMap((el) =>
    el.type === "todo" ? el.items.flatMap((item, index) => (item.done || !item.text.trim() ? [] : [{ el, index, item }])) : [],
  );
}

/** Ticks or unticks a task on any canvas. Null if it is no longer there. */
export async function tickAnywhere({ el, index, item }: Task): Promise<Task | null> {
  let changed: Task | null = null;
  await changeCanvas(el.canvasId, [], (current) => {
    const now = current[el.id];
    const found = now?.type === "todo" && !now.locked && now.items[index];
    if (!found || found.text !== item.text || found.done !== item.done) return [];
    const next = tick(found, today());
    const list = fit({ ...now, items: now.items.map((old, i) => (i === index ? next : old)) });
    changed = { el: list, index, item: next };
    return [list];
  });
  return changed;
}

/** Notes, texts and everything with a label, of all canvases. */
export async function allTexts() {
  endEdit();
  await saver.flush();
  const others = await db.elements.where("canvasId").notEqual(getState().canvasId).toArray();
  return [...Object.values(getState().elements), ...others].filter(
    (el) => textOf(el).trim() !== "" || !!el.labels,
  );
}

export async function loadTrash(): Promise<TrashRow[]> {
  await saver.flush();
  return (await db.trash.toArray()).sort((a, b) => b.deletedAt - a.deletedAt);
}

/** Puts a deleted item back where it was, as an undoable step, and shows it. */
export async function restoreFromTrash({ id, element }: TrashRow) {
  if (element.canvasId === UNSORTED_ID) {
    const back = (await db.elements.get(id)) ? { ...element, id: crypto.randomUUID() } : element;
    updateUnsorted({ [back.id]: fit(back) });
    await saver.flush();
    if (back !== element) await saver.track(() => db.trash.delete(id));
    return goToElement(back);
  }
  const { canvases, canvasId } = getState();
  const home = canvases.some((c) => c.id === element.canvasId) ? element.canvasId : canvasId;
  if (!(await switchCanvas(home)) || !(await settle())) return;
  // Something with this id can be back already, for example from a backup.
  const taken = await db.elements.get(id);
  const restored = { ...element, canvasId: home, ...(taken && { id: crypto.randomUUID() }), z: topZ() + 1 };
  commit({ [restored.id]: fit(restored) }, { immediate: true, trash: true });
  if (taken) await saver.track(() => db.trash.delete(id));
  await goToElement(restored);
}

/** Their files go at the next start, together with the ones only undo still needs. */
export const deleteFromTrash = (ids: string[]) =>
  saver.track(async () => {
    await saver.flush();
    await db.trash.bulkDelete(ids);
  });

let askedForPersistence = false;

/** Asks the browser not to evict this site's data. Done once there is something to lose. */
export async function requestPersistence(force = false): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  if (askedForPersistence && !force) return false;
  askedForPersistence = true;
  return navigator.storage.persist();
}

export async function storageInfo() {
  const estimate = await navigator.storage?.estimate?.();
  return {
    usage: estimate?.usage ?? 0,
    quota: estimate?.quota ?? 0,
    persisted: (await navigator.storage?.persisted?.()) ?? false,
  };
}

let warnedAboutSpace = false;

async function warnIfNearlyFull() {
  const { usage, quota } = await storageInfo();
  if (warnedAboutSpace || !quota || usage / quota < 0.9) return;
  warnedAboutSpace = true;
  toast("Storage is over 90% full. Export a backup and remove media you no longer need.");
}

/**
 * Adds images and videos around a screen position, or to the "Unsorted" panel.
 * Each file is stored before it appears.
 */
export async function addFiles(files: File[], at: Point | "unsorted" = screenCenter()) {
  if (!files.length) return;
  const { canvasId } = getState();
  const keep = at === "unsorted";
  const center = keep ? { x: 0, y: 0 } : toWorld(at, getState().viewport);
  endEdit();

  const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const documents = files.filter(isPdf);
  if (documents.length) {
    await addDocuments(documents, keep, center);
    files = files.filter((file) => !isPdf(file));
    if (!files.length) return;
  }

  await saver.track(async () => {
    const results = await Promise.allSettled(files.map(readMedia));
    const errors = results.flatMap((r) => (r.status === "rejected" ? [r.reason as Error] : []));
    const media = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    // Comfortable on a large screen, and never wider than a phone.
    const limit = Math.min(420, getState().screen.width * 0.6);
    const rects = layoutAround(
      media.map((m) => (m.asset.kind === "audio" ? AUDIO : initialSize(m.asset, limit))),
      center,
    );
    const base = topZ();
    const added: (MediaElement | AudioElement)[] = [];

    for (const [i, { asset, animated, duration }] of media.entries()) {
      const { kind, id: assetId, name } = asset;
      const place = { id: crypto.randomUUID(), canvasId, assetId, ...rects[i]!, z: base + i + 1 };
      const element: MediaElement | AudioElement =
        kind === "audio"
          ? { ...place, type: "audio", name: name.replace(/\.[^.]+$/, ""), duration }
          : { ...place, type: kind, ...(animated && { animated }) };
      try {
        if (keep) await db.assets.put(asset);
        else await saveMedia(db, asset, element);
        added.push(element);
      } catch (error) {
        errors.push(
          new MediaError(
            isQuotaError(error)
              ? `There isn’t enough storage left for “${asset.name}”.`
              : `“${asset.name}” couldn’t be saved.`,
          ),
        );
      }
    }
    // Large files take a moment. By now, another canvas may be open.
    if (keep) {
      updateUnsorted(Object.fromEntries(toUnsorted(added).map((el) => [el.id, el])));
      await saver.flush();
    } else if (added.length && getState().canvasId === canvasId) {
      commit(Object.fromEntries(added.map((el) => [el.id, el])), { stored: true });
      select(added.map((el) => el.id));
    }
    if (errors.length > 3) toast(`${errors.length} files couldn’t be added. ${errors[0]!.message}`);
    else for (const e of errors) toast(e instanceof MediaError ? e.message : "A file couldn’t be added.");
  });

  void requestPersistence();
  void warnIfNearlyFull();
}

/** Adds the pages of PDFs as images. On a canvas, each PDF gets a frame of its own. */
async function addDocuments(files: File[], keep: boolean, center: Point) {
  const { addPdf, pagesOf } = await import("./pdf");
  for (const [i, file] of files.entries()) {
    try {
      if (keep) await addFiles(await pagesOf(file), "unsorted");
      else await addPdf(file, { x: center.x + i * 60, y: center.y + i * 60 });
    } catch (error) {
      const full = isQuotaError(error) && `There isn’t enough storage left for “${file.name}”.`;
      toast(full || (error instanceof MediaError ? error.message : `“${file.name}” couldn’t be added.`));
    }
  }
  void requestPersistence();
  void warnIfNearlyFull();
}

/**
 * Changes items on any canvas, open or not, as one undo step. `make` gets the current items.
 * Resolves to false if the result could not be stored yet.
 */
export async function changeCanvas(
  canvasId: string,
  assets: Asset[],
  make: (current: Record<string, CanvasElement>) => CanvasElement[],
): Promise<boolean> {
  if (!(await saver.flush())) return false;
  const isOpen = () => getState().canvasId === canvasId;
  const direct = (els: CanvasElement[]): Changes => Object.fromEntries(els.map((el) => [el.id, el]));

  if (canvasId === UNSORTED_ID) {
    if (assets.length) await saver.track(() => db.assets.bulkPut(assets));
    updateUnsorted(direct(make(getState().unsorted).filter(canKeep)));
    return saver.flush();
  }
  if (isOpen() && !assets.length) {
    commit(direct(make(getState().elements)), { immediate: true });
    return saver.flush();
  }
  return saver.track(async () => {
    const before = isOpen()
      ? getState().elements
      : Object.fromEntries((await loadElements(db, canvasId)).map((el) => [el.id, el]));
    const changes = followChanges(before, direct(make(before)));
    const items = Object.values(changes).flatMap((el) => el ?? []);
    // Media and the items showing it are stored together, or not at all.
    await db.transaction("rw", db.assets, db.elements, async () => {
      await db.assets.bulkPut(assets);
      await db.elements.bulkPut(items);
    });
    if (isOpen()) commit(changes, { stored: true });
    else {
      const old: Changes = Object.fromEntries(items.map((el) => [el.id, before[el.id] ?? null]));
      const past = histories.get(canvasId)?.past ?? [];
      histories.set(canvasId, { past: [...past, { before: old, after: changes }], future: [] });
    }
    return true;
  });
}

export async function exportBackup() {
  endEdit();
  // Exported from memory, so a backup still works while saving fails.
  await saver.flush();
  const { elements, settings, canvasId, unsorted } = getState();
  const others = await db.elements.where("canvasId").noneOf([canvasId, UNSORTED_ID]).toArray();
  const waiting = Object.values(unsorted);
  const { blob, skipped } = await createBackup(
    db,
    [...Object.values(elements), ...others, ...waiting],
    [...currentCanvases(), ...(waiting.length ? [UNSORTED_CANVAS] : [])],
    { ...settings, currentCanvasId: canvasId },
  );
  download(blob, backupFileName(settings.workspaceName));
  toast(
    skipped
      ? `Backup exported without ${skipped} ${skipped === 1 ? "item" : "items"} whose media can’t be read.`
      : "Backup exported",
  );
}

export async function exportImage() {
  endEdit();
  const { elements, selection, canvases, canvasId } = getState();
  const selected = selection.flatMap((id) => elements[id] ?? []);
  const { renderImage } = await import("./export-image");
  const blob = await renderImage(selected.length ? selected : Object.values(elements));
  const name = canvases.find((c) => c.id === canvasId)?.name ?? DEFAULT_CANVAS_NAME;
  download(blob, backupFileName(name).replace(/zip$/, "png"));
  toast("Image exported");
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Name of the button that saves the files behind `els`, or null if there are none. */
export function saveLabel(els: CanvasElement[]): string | null {
  const files = els.filter(isFile);
  if (!files.length) return null;
  return files.length === 1 ? `Save ${files[0]!.type}` : `Save ${files.length} files`;
}

/** Saves the original files, exactly as they were added. Images that were edited are saved as they look. */
export async function saveFiles(els: CanvasElement[]) {
  const wanted = els.filter(isFile).map((el) => {
    const { crop, filter } = el.type === "image" ? el : {};
    return { id: el.assetId, edits: crop || filter ? { crop, filter } : null };
  });
  const files = [...new Map(wanted.map((file) => [JSON.stringify(file), file])).values()];
  let missing = 0;
  for (const [i, { id, edits }] of files.entries()) {
    const asset = await db.assets.get(id);
    if (!asset) {
      missing++;
      continue;
    }
    // Browsers drop downloads that start at the very same moment.
    if (i) await new Promise((resolve) => setTimeout(resolve, 250));
    const extension = EXTENSIONS[asset.mime] ?? "bin";
    const name = /\.[a-z\d]{2,5}$/i.test(asset.name) ? asset.name : `${asset.name}.${extension}`;
    if (!edits) download(asset.blob, name);
    else {
      const blob = await editedFile(asset.blob, edits, asset.mime);
      download(blob, name.replace(/\.[^.]+$/, `.${EXTENSIONS[blob.type] ?? "png"}`));
    }
  }
  if (missing) toast(missing === 1 ? "One file can’t be found." : `${missing} files can’t be found.`);
}

const inTransaction = <T>(work: () => Promise<T>) =>
  db.transaction("rw", db.elements, db.canvases, db.settings, work);

export async function importBackup(backup: Backup, mode: RestoreMode) {
  endEdit();
  if (!(await saver.flush())) throw new Error("Your current changes aren’t saved yet, so nothing was imported.");
  const before = await inTransaction(async () => ({
    elements: await db.elements.toArray(),
    canvases: await db.canvases.toArray(),
    settings: await db.settings.toArray(),
  }));
  const { added, skipped } = await saver
    .track(() => restoreBackup(db, backup, mode))
    .catch((error) => {
      throw new Error(
        isQuotaError(error)
          ? "There isn’t enough storage for this backup. Nothing was changed."
          : "The backup couldn’t be written. Nothing was changed.",
      );
    });

  async function undoImport() {
    endEdit();
    await saver.flush();
    await saver.track(() =>
      inTransaction(async () => {
        await Promise.all([db.elements.clear(), db.canvases.clear(), db.settings.clear()]);
        await db.elements.bulkPut(before.elements);
        await db.canvases.bulkPut(before.canvases);
        await db.settings.bulkPut(before.settings);
      }),
    );
    histories.clear();
    clearHistory();
    await reload();
  }

  if (mode === "replace") histories.clear();
  else histories.set(getState().canvasId, { past: getState().past, future: getState().future });
  await reload();
  const here = added.filter((el) => el.canvasId === getState().canvasId);
  if (here.length) reveal(here);
  else {
    const elsewhere = added.find((el) => el.canvasId !== UNSORTED_ID);
    if (elsewhere) await switchCanvas(elsewhere.canvasId);
    else if (added.length) useStore.setState({ unsortedOpen: true });
  }
  void requestPersistence();

  const count = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;
  if (mode === "merge" && !added.length) return toast("Everything in this backup is already here");
  const message =
    mode === "replace"
      ? `Restored ${count(added.length)}`
      : `Added ${count(added.length)}${skipped ? `, ${skipped} already here` : ""}`;
  const run = () => void undoImport().catch(() => toast("The import couldn’t be undone."));
  toast(message, { label: "Undo", run }, { duration: 60_000, untilChange: true });
}

/** Stores pending changes and stops this tab from editing. */
export async function releaseWorkspace() {
  endEdit();
  await saver.flush();
  disconnectPersistence();
  histories.clear();
  clearHistory();
  useStore.setState({ ready: false, selection: [], soundId: null });
}

