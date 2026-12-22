import { parseElement } from "./backup";
import { AUDIO, initialSize, MediaError, readMedia } from "./media";
import { boundsOf, toWorld } from "./geometry";
import { fit, LINK, NOTE, TEXT, TODO } from "./measure";
import {
  type CanvasRequest,
  failedName,
  INBOX,
  type NewItem,
  REQUEST_FORMAT,
  REQUEST_NAME,
  REQUEST_VERSION,
} from "./requests";
import { getState, toast } from "./store";
import { type Asset, type CanvasElement, type CanvasInfo, type Point, type Rect, START_VIEW } from "./types";
import { changeCanvas, goToElement } from "./workspace";

type Dir = FileSystemDirectoryHandle;

const GAP = 24;
/** Room inside a frame, and between new and existing items. */
const MARGIN = 40;
const MEDIA_SIZE = 320;
const PATIENCE = 10_000;

/** A request that will never work. The message goes to Claude and to the user. */
class RequestError extends Error {}

/** Null if the file seems to be still on its way, for example from another computer. */
async function parse(file: File): Promise<CanvasRequest | null> {
  let request: CanvasRequest;
  try {
    request = JSON.parse(await file.text());
  } catch {
    if (Date.now() - file.lastModified < PATIENCE) return null;
    throw new RequestError("The request is damaged.");
  }
  if (request?.format !== REQUEST_FORMAT || !Array.isArray(request.add) || !Array.isArray(request.edit)) {
    throw new RequestError("The request is damaged.");
  }
  if (request.version > REQUEST_VERSION) throw new RequestError("Kept has to be updated first. Reload the app.");
  return request;
}

/** New items without a place. Everything goes through the same checks as an import. */
async function build(item: NewItem, canvasId: string, inbox: Dir): Promise<{ el: CanvasElement; asset?: Asset }> {
  const place = { id: item.id, canvasId, x: 0, y: 0, width: 1, height: 1, z: 1 };
  if (item.type === "file") {
    const data = await (await inbox.getFileHandle(item.file)).getFile();
    const { asset, animated, duration } = await readMedia(new File([data], String(item.name)));
    const size = asset.kind === "audio" ? AUDIO : initialSize(asset, MEDIA_SIZE);
    const raw = { ...place, ...size, type: asset.kind, assetId: asset.id, animated, duration };
    return { el: parseElement({ ...raw, name: asset.name.replace(/\.[^.]+$/, "") }, () => asset.kind), asset };
  }
  const size =
    item.type === "link"
      ? { width: LINK.width, height: LINK.height }
      : item.type === "note"
        ? { width: item.text?.length > 400 ? 360 : NOTE.width, height: 1 }
        : { width: item.type === "todo" ? TODO.width : MEDIA_SIZE, height: 1 };
  const text = item.type === "text" ? { fontSize: TEXT.fontSize, autoWidth: String(item.text).length < 30 } : {};
  return { el: fit(parseElement({ ...item, ...place, ...size, ...text }, () => undefined)) };
}

/** Columns of about equal height, right of everything that is there. */
function arrange(added: CanvasElement[], current: CanvasElement[], canvas: CanvasInfo, inFrame: boolean) {
  const columns = Math.min(4, Math.ceil(Math.sqrt(added.length)));
  const step = Math.max(...added.map((el) => el.width)) + GAP;
  const heights = Array<number>(columns).fill(0);
  const placed = added.map((el) => {
    const column = heights.indexOf(Math.min(...heights));
    const at = { x: column * step, y: heights[column]! };
    heights[column] = at.y + el.height + GAP;
    return { ...el, ...at };
  });
  const box = boundsOf(placed)!;
  const margin = inFrame ? MARGIN : 0;
  const existing = boundsOf(current);
  let origin: Point;
  if (existing) origin = { x: existing.x + existing.width + MARGIN * 2 + margin, y: existing.y + margin };
  else {
    const { screen, canvasId, viewport } = getState();
    const middle = toWorld(
      { x: screen.width / 2, y: screen.height / 2 },
      canvas.id === canvasId ? viewport : (canvas.viewport ?? START_VIEW),
    );
    origin = { x: middle.x - box.width / 2, y: middle.y - box.height / 2 };
  }
  return placed.map((el) => ({ ...el, x: el.x + origin.x, y: el.y + origin.y }));
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function applyEdits(request: CanvasRequest, current: Record<string, CanvasElement>): CanvasElement[] {
  return request.edit.flatMap((edit) => {
    const el = current[edit.id];
    if (!el) throw new RequestError("The item is no longer on the canvas.");
    const conflict = new RequestError("The item was changed in the meantime. Read it again first.");
    const locked = new RequestError("The item is locked in Kept. The user has to unlock it first.");
    const check = (raw: CanvasElement) => fit(parseElement(raw, () => undefined));
    if (edit.type === "text" && (el.type === "note" || el.type === "text")) {
      if (el.text === edit.text) return [];
      if (el.locked) throw locked;
      if (el.text !== edit.was) throw conflict;
      return [check({ ...el, text: edit.text })];
    }
    if (edit.type === "todo" && el.type === "todo") {
      if (same(el.items, edit.items)) return [];
      if (el.locked) throw locked;
      if (!same(el.items, edit.was)) throw conflict;
      return [check({ ...el, items: edit.items })];
    }
    throw new RequestError("This kind of item can’t be changed like that.");
  });
}

/** Carries out a request. Doing it twice changes nothing more. False: try again later. */
async function carryOut(request: CanvasRequest, inbox: Dir): Promise<boolean> {
  const canvas = getState().canvases.find((c) => c.id === request.canvasId);
  if (!canvas) throw new RequestError("The canvas no longer exists.");
  const built: Awaited<ReturnType<typeof build>>[] = [];
  for (const item of request.add) built.push(await build(item, canvas.id, inbox));

  let changed: CanvasElement[] = [];
  const stored = await changeCanvas(
    canvas.id,
    built.flatMap(({ asset }) => asset ?? []),
    (current) => {
      const all = Object.values(current);
      changed = applyEdits(request, current);
      const fresh = built.map(({ el }) => el).filter((el) => !current[el.id]);
      if (!fresh.length) return changed;
      const { frame } = request;
      const top = all.reduce((max, el) => Math.max(max, el.z), 0);
      const placed = arrange(fresh, all, canvas, !!frame).map((el, i) => ({ ...el, z: top + i + 1 }));
      if (frame) {
        const box = boundsOf(placed)!;
        const around: Rect = {
          x: box.x - MARGIN,
          y: box.y - MARGIN,
          width: box.width + MARGIN * 2,
          height: box.height + MARGIN * 2,
        };
        const z = all.reduce((min, el) => Math.min(min, el.z), 1) - 1;
        const raw = { ...around, id: frame.id, canvasId: canvas.id, z, type: "frame", title: frame.title };
        changed.push(parseElement(raw, () => undefined));
      }
      changed.push(...placed);
      return changed;
    },
  );
  if (stored && changed.length) announce(request, changed);
  return stored;
}

function announce(request: CanvasRequest, changed: CanvasElement[]) {
  const n = request.add.length;
  const what = n ? `added ${n === 1 ? "an item" : `${n} items`}` : "changed an item";
  const { canvasId, canvases } = getState();
  const place = request.canvasId === canvasId ? "" : ` on “${canvases.find((c) => c.id === request.canvasId)?.name}”`;
  const target = changed.find((el) => el.type === "frame") ?? changed[0]!;
  toast(`Claude ${what}${place}`, { label: "Show", run: () => void goToElement(target) });
}

/** Requests that are done, in case one can't be removed from the folder. */
const done = new Set<string>();

/** Carries out what is waiting in the folder. `sync` brings the folder up to date afterwards. */
export async function processInbox(root: Dir, sync: () => Promise<void>) {
  let inbox: Dir;
  try {
    inbox = await root.getDirectoryHandle(INBOX);
  } catch {
    return; // Nobody has asked for anything yet.
  }
  const names: string[] = [];
  for await (const entry of inbox.values()) if (REQUEST_NAME.test(entry.name)) names.push(entry.name);

  for (const name of names.sort()) {
    // Not while the user is in the middle of something.
    const { editingId, moving } = getState();
    if (editingId || moving) return;
    const request: { value?: CanvasRequest } = {};
    if (!done.has(name)) {
      try {
        const parsed = await parse(await (await inbox.getFileHandle(name)).getFile());
        if (!parsed) return;
        request.value = parsed;
        if (!(await carryOut(request.value, inbox))) return;
        done.add(name);
        // The folder shows the result before the request goes, so the server can read it at once.
        await sync();
      } catch (error) {
        const reason =
          error instanceof RequestError || error instanceof MediaError
            ? error.message
            : "Kept couldn’t carry this out.";
        console.warn("Request from Claude failed", error);
        done.add(name);
        const out = await (await inbox.getFileHandle(failedName(name), { create: true })).createWritable();
        await out.write(reason);
        await out.close();
        toast(`Claude couldn’t change the canvas. ${reason}`);
      }
    }
    const files = request.value?.add?.flatMap((item) => (item.type === "file" ? [item.file] : [])) ?? [];
    for (const file of [...files, name]) await inbox.removeEntry(file).catch(() => {});
  }
}
