import type { Table } from "dexie";
import type { SettingRow, WorkspaceDB } from "./db";
import type { CanvasElement, CanvasInfo, Changes, Settings, TrashRow } from "./types";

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

/** Changes per table. A null value deletes the row. */
type Batch = {
  elements: Map<string, CanvasElement | null>;
  canvases: Map<string, CanvasInfo | null>;
  settings: Map<string, SettingRow | null>;
  trash: Map<string, TrashRow | null>;
};
const TABLES = ["elements", "canvases", "settings", "trash"] as const;

const emptyBatch = (): Batch => ({
  elements: new Map(),
  canvases: new Map(),
  settings: new Map(),
  trash: new Map(),
});
const isEmpty = (b: Batch) => TABLES.every((t) => b[t].size === 0);

/** Both batches in one, where `newer` wins. */
const merge = (older: Batch, newer: Batch): Batch => ({
  elements: new Map([...older.elements, ...newer.elements]),
  canvases: new Map([...older.canvases, ...newer.canvases]),
  settings: new Map([...older.settings, ...newer.settings]),
  trash: new Map([...older.trash, ...newer.trash]),
});

/**
 * Collects changes and writes them in one transaction. Changes leave the queue only
 * once their transaction has committed. After a failure they stay queued and are retried.
 */
export function createSaver({ db, onStatus, delay = 600, maxWait = 3000, retryDelay = 5000 }: Options) {
  let queue = emptyBatch();
  /** The batch being written. Needed again if the page closes before it is done. */
  let inFlight = emptyBatch();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waitingSince = 0;
  let writing: Promise<boolean> | null = null;
  let external = 0;
  let failed = false;

  const isDirty = () => !isEmpty(queue) || writing !== null;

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
    const batch = queue;
    queue = emptyBatch();
    inFlight = batch;
    waitingSince = 0;
    try {
      await db.transaction("rw", db.elements, db.canvases, db.settings, db.trash, async () => {
        for (const name of TABLES) {
          const rows = [...batch[name]] as [string, object | null][];
          const puts = rows.flatMap(([, row]) => (row ? [row] : []));
          const deletes = rows.flatMap(([key, row]) => (row ? [] : [key]));
          const table = db[name] as Table<object, string>;
          if (puts.length) await table.bulkPut(puts);
          if (deletes.length) await table.bulkDelete(deletes);
        }
      });
      failed = false;
      return true;
    } catch (error) {
      // Put the batch back, letting anything newer win.
      queue = merge(batch, queue);
      report(error);
      schedule(retryDelay);
      return false;
    } finally {
      inFlight = emptyBatch();
    }
  }

  const startWrite = () =>
    (writing ??= writeBatch().finally(() => {
      writing = null;
    }));

  /** Writes what is due. Changes made meanwhile wait for their own quiet period. */
  async function writeOnce() {
    if (writing) await writing;
    if (isEmpty(queue)) return report();
    if (await startWrite()) report();
  }

  /** Writes everything now. Resolves to false if the data could not be stored. */
  async function flush(): Promise<boolean> {
    clearTimeout(timer);
    while (writing || !isEmpty(queue)) {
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
    const batch = merge(inFlight, queue);
    try {
      const tx = db.backendDB().transaction([...TABLES], "readwrite", { durability: "strict" });
      for (const name of TABLES) {
        const store = tx.objectStore(name);
        for (const [key, row] of batch[name]) {
          if (row) store.put(row);
          else store.delete(key);
        }
      }
      tx.commit();
    } catch {
      // The regular save still has these changes and reports its own errors.
    }
  }

  function queued(immediate: boolean, quiet: boolean) {
    if (!quiet) report();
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
      for (const id in changes) {
        queue.elements.set(id, changes[id] ?? null);
        // Whatever is on a canvas again is no longer in the trash.
        if (changes[id]) queue.trash.set(id, null);
      }
      queued(immediate, false);
    },
    /** Goes before the removal of the items, so that both are written together. */
    queueTrash(elements: CanvasElement[]) {
      const deletedAt = Date.now();
      for (const element of elements) queue.trash.set(element.id, { id: element.id, deletedAt, element });
    },
    /** `quiet` leaves the indicator alone, for view state such as scrolling around. */
    queueCanvas(canvas: CanvasInfo, quiet = false) {
      queue.canvases.set(canvas.id, canvas);
      queued(false, quiet);
    },
    queueSettings(patch: Partial<Settings>, quiet = false) {
      for (const [key, value] of Object.entries(patch)) queue.settings.set(key, { key, value });
      queued(false, quiet);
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
