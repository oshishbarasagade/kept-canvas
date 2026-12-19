import type { SettingRow, WorkspaceDB } from "./db";
import type { CanvasElement, Changes, Settings } from "./types";

export type SaveStatus = "saving" | "saved" | "error";

type Options = {
  db: WorkspaceDB;
  onStatus: (status: SaveStatus, error?: unknown) => void;
  /** Quiet time before a write. */
  delay?: number;
  /** Longest time a change may wait while the user keeps going, e.g. in a long drag. */
  maxWait?: number;
  retryDelay?: number;
};

/**
 * Collects changes and writes them in one transaction. Changes leave the queue only
 * once their transaction has committed. After a failure they stay queued and are retried.
 */
export function createSaver({ db, onStatus, delay = 600, maxWait = 3000, retryDelay = 5000 }: Options) {
  const elements = new Map<string, CanvasElement | null>();
  const settings = new Map<string, unknown>();
  /** The batch being written. Needed again if the page closes before it is done. */
  let inFlight = { els: new Map<string, CanvasElement | null>(), sets: new Map<string, unknown>() };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingSince = 0;
  let writing: Promise<boolean> | null = null;
  let external = 0;
  let failed = false;

  const isDirty = () => elements.size > 0 || settings.size > 0 || writing !== null;

  const report = (error?: unknown) => {
    if (error !== undefined) failed = true;
    if (failed) onStatus("error", error);
    else onStatus(isDirty() || external > 0 ? "saving" : "saved");
  };

  function schedule(wait: number) {
    clearTimeout(timer);
    timer = setTimeout(() => void writeOnce(), wait);
  }

  async function writeBatch(): Promise<boolean> {
    const els = new Map(elements);
    const sets = new Map(settings);
    elements.clear();
    settings.clear();
    inFlight = { els, sets };
    waitingSince = 0;
    try {
      const puts: CanvasElement[] = [];
      const deletes: string[] = [];
      for (const [id, el] of els) {
        if (el) puts.push(el);
        else deletes.push(id);
      }
      const rows: SettingRow[] = [...sets].map(([key, value]) => ({ key, value }));
      await db.transaction("rw", db.elements, db.settings, async () => {
        if (puts.length) await db.elements.bulkPut(puts);
        if (deletes.length) await db.elements.bulkDelete(deletes);
        if (rows.length) await db.settings.bulkPut(rows);
      });
      failed = false;
      return true;
    } catch (error) {
      // Put the batch back, letting anything newer win.
      for (const [id, el] of els) if (!elements.has(id)) elements.set(id, el);
      for (const [key, value] of sets) if (!settings.has(key)) settings.set(key, value);
      report(error);
      schedule(retryDelay);
      return false;
    } finally {
      inFlight = { els: new Map(), sets: new Map() };
    }
  }

  const startWrite = () =>
    (writing ??= writeBatch().finally(() => {
      writing = null;
    }));

  /** Writes what is due. Changes made meanwhile wait for their own quiet period. */
  async function writeOnce() {
    if (writing) await writing;
    if (!elements.size && !settings.size) return report();
    if (await startWrite()) report();
  }

  /** Writes everything now. Resolves to false if the data could not be stored. */
  async function flush(): Promise<boolean> {
    clearTimeout(timer);
    while (writing || elements.size || settings.size) {
      if (!(await startWrite())) return false;
    }
    report();
    return true;
  }

  /**
   * Last chance to save while the page is closing. Nothing asynchronous is certain to run
   * any more, so all requests are sent and committed within this call, without Dexie.
   * Changes also stay queued, in case the page lives on. Writing them twice is harmless.
   */
  function flushOnExit() {
    if (!isDirty() || !db.isOpen()) return;
    const els = new Map([...inFlight.els, ...elements]);
    const sets = new Map([...inFlight.sets, ...settings]);
    try {
      const tx = db
        .backendDB()
        .transaction(["elements", "settings"], "readwrite", { durability: "strict" });
      const elementStore = tx.objectStore("elements");
      const settingStore = tx.objectStore("settings");
      for (const [id, el] of els) {
        if (el) elementStore.put(el);
        else elementStore.delete(id);
      }
      for (const [key, value] of sets) settingStore.put({ key, value });
      tx.commit();
    } catch {
      // The regular save still has these changes and reports its own errors.
    }
  }

  function queued(immediate: boolean) {
    const now = Date.now();
    waitingSince ||= now;
    if (immediate) void flush();
    else schedule(Math.min(delay, Math.max(0, waitingSince + maxWait - now)));
  }

  return {
    flush,
    flushOnExit,
    isDirty,
    queue(changes: Changes, immediate = false) {
      for (const id in changes) elements.set(id, changes[id] ?? null);
      report();
      queued(immediate);
    },
    /** `quiet` leaves the indicator alone, for view state such as scrolling around. */
    queueSettings(patch: Partial<Settings>, quiet = false) {
      for (const [key, value] of Object.entries(patch)) settings.set(key, value);
      if (!quiet) report();
      queued(false);
    },
    /** Shows the status of a write that goes to the database directly, such as media. */
    async track<T>(work: () => Promise<T>): Promise<T> {
      external++;
      report();
      try {
        return await work();
      } finally {
        external--;
        report();
      }
    },
  };
}

export type Saver = ReturnType<typeof createSaver>;
