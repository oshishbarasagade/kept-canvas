import { type Backup, backupFileName, createBackup, type RestoreMode, restoreBackup } from "./backup";
import { db, isQuotaError, loadWorkspace, purgeUnusedAssets, saveMedia } from "./db";
import { layoutAround, toWorld } from "./geometry";
import { initialSize, MediaError, readMedia } from "./media";
import { createSaver } from "./saver";
import {
  clearHistory,
  commit,
  connectPersistence,
  endEdit,
  getState,
  reveal,
  screenCenter,
  select,
  toast,
  topZ,
  useStore,
} from "./store";
import type { CanvasElement, MediaElement, Point } from "./types";

const FULL = "Your browser’s storage is full. Delete some media, then try again.";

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
    await purgeUnusedAssets(db).catch(() => {});
  }
  return saver.flush();
}

export async function openWorkspace() {
  const { elements, settings } = await loadWorkspace(db);
  const { viewport, ...rest } = settings;
  useStore.setState({
    ready: true,
    elements: Object.fromEntries(elements.map((el) => [el.id, el])),
    settings: rest,
    viewport,
  });
  connectPersistence({
    elements: (changes, immediate) => saver.queue(changes, immediate),
    settings: (patch, quiet) => saver.queueSettings(patch, quiet),
  });
  // Safe here: a fresh start has no undo history that could need old media.
  void purgeUnusedAssets(db).catch(() => {});
}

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

/** Adds images and videos around a screen position. Each file is stored before it appears. */
export async function addFiles(files: File[], at: Point = screenCenter()) {
  if (!files.length) return;
  const center = toWorld(at, getState().viewport);
  endEdit();

  await saver.track(async () => {
    const results = await Promise.allSettled(files.map(readMedia));
    const errors = results.flatMap((r) => (r.status === "rejected" ? [r.reason as Error] : []));
    const media = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    // Comfortable on a large screen, and never wider than a phone.
    const limit = Math.min(420, getState().screen.width * 0.6);
    const rects = layoutAround(media.map((m) => initialSize(m.asset, limit)), center);
    const base = topZ();
    const added: MediaElement[] = [];

    for (const [i, { asset, animated }] of media.entries()) {
      const element: MediaElement = {
        id: crypto.randomUUID(),
        type: asset.kind,
        assetId: asset.id,
        ...rects[i]!,
        z: base + i + 1,
        ...(animated && { animated }),
      };
      try {
        await saveMedia(db, asset, element);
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
    if (added.length) {
      commit(Object.fromEntries(added.map((el) => [el.id, el])), { stored: true });
      select(added.map((el) => el.id));
    }
    if (errors.length > 3) toast(`${errors.length} files couldn’t be added. ${errors[0]!.message}`);
    else for (const e of errors) toast(e instanceof MediaError ? e.message : "A file couldn’t be added.");
  });

  void requestPersistence();
  void warnIfNearlyFull();
}

export async function exportBackup() {
  endEdit();
  // Exported from memory, so a backup still works while saving fails.
  await saver.flush();
  const { elements, settings, viewport } = getState();
  const { blob, skipped } = await createBackup(db, Object.values(elements), { ...settings, viewport });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = backupFileName(settings.workspaceName);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  toast(
    skipped
      ? `Backup exported without ${skipped} ${skipped === 1 ? "item" : "items"} whose media can’t be read.`
      : "Backup exported",
  );
}

export async function importBackup(backup: Backup, mode: RestoreMode) {
  endEdit();
  if (!(await saver.flush())) throw new Error("Your current changes aren’t saved yet, so nothing was imported.");
  const result = await saver
    .track(() => restoreBackup(db, backup, mode))
    .catch((error) => {
      throw new Error(
        isQuotaError(error)
          ? "There isn’t enough storage for this backup. Nothing was changed."
          : "The backup couldn’t be written. Nothing was changed.",
      );
    });

  select([]);
  commit(result.changes, { stored: true });
  if (result.settings) {
    const { viewport, ...settings } = result.settings;
    useStore.setState({ settings, viewport });
  }
  const added = Object.values(result.changes).filter((el): el is CanvasElement => el !== null);
  if (added.length) reveal(added);
  void requestPersistence();

  const count = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;
  if (mode === "replace") toast(`Restored ${count(result.added)}`);
  else if (!result.added) toast("Everything in this backup is already on your canvas");
  else {
    toast(`Added ${count(result.added)}${result.skipped ? `, ${result.skipped} already here` : ""}`);
  }
}

/** Stores pending changes and stops this tab from editing. */
export async function releaseWorkspace() {
  endEdit();
  await saver.flush();
  connectPersistence({ elements: () => {}, settings: () => {} });
  useStore.setState({ ...getState(), ready: false, selection: [], soundId: null });
}

