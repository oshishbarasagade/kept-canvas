import { db } from "./db";
import { chooseHome, FolderConflict, readManifest, writeFolder } from "./folder";
import { processInbox } from "./inbox";
import { endEdit, type FolderState, getState, toast, useStore } from "./store";
import { saver } from "./workspace";

const ACCESS = { mode: "readwrite" } as const;
/** Pause after a save before the folder is updated, so that quick edits are written once. */
const DELAY = 1500;

export const folderSupported = () => "showDirectoryPicker" in window;

const update = (patch: Partial<FolderState>) =>
  useStore.setState((s) => (s.folder ? { folder: { ...s.folder, message: undefined, ...patch } } : s));

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let again = false;

async function run() {
  const row = await db.folder.get("folder");
  if (!row) return;
  if ((await row.handle.queryPermission?.(ACCESS)) === "prompt") return update({ status: "paused" });
  update({ status: "syncing" });
  try {
    // The folder only ever receives what is safely stored here.
    if (!(await saver.flush())) throw new Error("Your latest changes aren’t saved yet.");
    await writeFolder(db, row.handle, row.revisions, (revisions) => db.folder.update("folder", { revisions }));
    update({ status: "synced", syncedAt: Date.now() });
  } catch (error) {
    const before = getState().folder?.status;
    const name = error instanceof DOMException ? error.name : "";
    if (error instanceof FolderConflict) update({ status: "conflict" });
    else if (name === "NotAllowedError" || name === "SecurityError") update({ status: "paused" });
    else {
      update({
        status: "error",
        message:
          name === "NotFoundError"
            ? "The folder can’t be found. It may have been moved, renamed or deleted."
            : name === "QuotaExceededError"
              ? "The disk is full."
              : "The folder couldn’t be updated.",
      });
    }
    if (before !== getState().folder?.status) {
      toast("Your connected folder is no longer being updated.", { label: "Details", run: openSettings });
    }
  }
}

const openSettings = () => useStore.setState({ dialog: "settings" });

/** Updates the folder. Calls during an update lead to one more afterwards. */
export function syncNow(): Promise<void> {
  clearTimeout(timer);
  if (running) {
    again = true;
    return running;
  }
  const current = run().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  running = current;
  return current;
}

async function attach(handle: FileSystemDirectoryHandle, revisions: string[] = []) {
  await running;
  await db.folder.put({ key: "folder", handle, revisions });
  useStore.setState({ folder: { name: handle.name, status: "syncing" } });
  await syncNow();
}

/** Lets the user choose a folder. If it already holds a workspace, they decide what happens. */
export async function connectFolder() {
  endEdit();
  try {
    const picked = await window.showDirectoryPicker!({ id: "kept", mode: "readwrite", startIn: "documents" });
    const home = await chooseHome(picked, getState().settings.workspaceName);
    if (await readManifest(home)) useStore.setState({ importing: { kind: "folder", handle: home } });
    else await attach(home);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    toast("This folder can’t be used. Choose another one.");
  }
}

/** Called after the contents of a folder were imported. From then on it is ours to update. */
export async function adoptFolder(handle: FileSystemDirectoryHandle) {
  await attach(handle, [(await readManifest(handle))?.revision ?? ""]);
}

/** Asks for access again. The browser forgets it when the app is closed. */
export async function resumeFolder() {
  const row = await db.folder.get("folder");
  if (!row) return;
  if ((await row.handle.requestPermission?.(ACCESS)) === "denied") return;
  await syncNow();
}

export async function reviewFolder() {
  const row = await db.folder.get("folder");
  if (row) useStore.setState({ importing: { kind: "folder", handle: row.handle } });
}

/** Stops updating the folder. Its files stay as they are. */
export async function disconnectFolder() {
  clearTimeout(timer);
  again = false;
  await running;
  await db.folder.delete("folder");
  useStore.setState({ folder: null });
}

/** How often the folder is checked for requests, where the browser does not report changes. */
const CHECK = 2000;
let checking = false;

async function checkInbox() {
  if (checking || running || getState().folder?.status !== "synced") return;
  checking = true;
  try {
    const row = await db.folder.get("folder");
    if (row) await processInbox(row.handle, syncNow);
  } catch (error) {
    console.warn("The folder couldn’t be checked for requests", error);
  } finally {
    checking = false;
  }
}

/** Timers of a tab in the background are slowed down a lot. Reports of the browser are not. */
async function watch(): Promise<() => void> {
  const row = await db.folder.get("folder");
  if (!row || !window.FileSystemObserver) return () => {};
  const observer = new window.FileSystemObserver(() => void checkInbox());
  await observer.observe(row.handle, { recursive: true }).catch(() => {});
  return () => observer.disconnect();
}

/** Picks up the folder at startup and updates it after every save. Returns a stop function. */
export function startFolderSync() {
  let stopped = false;
  void db.folder.get("folder").then(async (row) => {
    if (!row || stopped) return;
    useStore.setState({ folder: { name: row.handle.name, status: "synced" } });
    await syncNow();
    if (getState().folder?.status === "paused") {
      toast(`Allow access to keep “${row.handle.name}” up to date.`, {
        label: "Allow",
        run: () => void resumeFolder(),
      });
    }
  });
  const interval = setInterval(() => void checkInbox(), CHECK);
  let watching: Promise<() => void> | null = null;
  const stopWatching = () => {
    void watching?.then((stop) => stop());
    watching = null;
  };
  const unsubscribe = useStore.subscribe((s, before) => {
    if (s.folder?.status !== before.folder?.status) {
      if (s.folder?.status === "synced") {
        watching ??= watch();
        void checkInbox();
      } else if (s.folder?.status !== "syncing") stopWatching();
    }
    if (!s.folder || s.saveStatus !== "saved" || before.saveStatus !== "saving") return;
    if (s.folder.status === "paused" || s.folder.status === "conflict") return;
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), DELAY);
  });
  return () => {
    stopped = true;
    unsubscribe();
    stopWatching();
    clearInterval(interval);
    clearTimeout(timer);
  };
}
