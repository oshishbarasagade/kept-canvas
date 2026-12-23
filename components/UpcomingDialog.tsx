import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { addDays, describeDue } from "@/lib/dates";
import { nameOfCanvas, toast, useStore } from "@/lib/store";
import { goToElement, openTasks, saver, type Task, tickAnywhere } from "@/lib/workspace";
import { Dialog } from "./Dialog";

const GROUPS = ["Overdue", "Today", "Tomorrow", "Next 7 days", "Later", "No date"] as const;
const SMALL = "text-[calc(11.5px*var(--text))]";
const keyOf = ({ el, index }: Task) => `${el.id} ${index}`;
/** Tasks without a time come first on their day. */
const order = ({ item }: Task) => `${item.due ?? "9999"} ${item.time ?? ""}`;

/** The open tasks of all canvases, sorted by when they are due. */
export function UpcomingDialog({ onClose }: { onClose: () => void }) {
  const today = useStore((s) => s.today);
  const clock = useStore((s) => s.clock);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    saver.flush().then(openTasks).then(setTasks, () => setTasks([]));
  }, []);

  const groupOf = ({ item: { due, time } }: Task): (typeof GROUPS)[number] => {
    if (!due) return "No date";
    if (describeDue(due, time, today, clock).state === "late") return "Overdue";
    if (due === today) return "Today";
    if (due === addDays(today, 1)) return "Tomorrow";
    return due <= addDays(today, 7) ? "Next 7 days" : "Later";
  };

  async function tick(task: Task) {
    setBusy(true);
    try {
      const next = await tickAnywhere(task);
      // The other tasks of the list have to know its new state too.
      if (next) setTasks((all) => all!.map((t) => (t.el.id === next.el.id ? { ...t, el: next.el, item: next.el.items[t.index]! } : t)));
      else setTasks(await openTasks());
    } catch {
      toast("The task couldn’t be changed.");
    } finally {
      setBusy(false);
    }
  }

  const sorted = [...(tasks ?? [])].sort((a, b) => order(a).localeCompare(order(b)));
  return (
    <Dialog label="Upcoming tasks" onClose={onClose} className="mx-auto mt-[10vh] mb-auto w-[460px] overflow-hidden">
      <div className="flex items-center px-5 pt-4 pb-2">
        <h2 className="flex-1 text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em]">Upcoming tasks</h2>
        <button type="button" aria-label="Close" onClick={onClose} className="icon-button -mr-1.5">
          <X size={16} strokeWidth={1.8} />
        </button>
      </div>
      <div className="max-h-[min(560px,72vh)] overflow-y-auto px-2.5 pb-3">
        {tasks?.length === 0 && (
          <p className="px-2.5 pt-1 pb-3 leading-5 text-muted">
            Nothing to do. Tasks from the to-do lists on all your canvases show up here.
          </p>
        )}
        {GROUPS.map((group) => {
          const inGroup = sorted.filter((task) => groupOf(task) === group);
          if (!inGroup.length) return null;
          return (
            <section key={group} aria-label={group}>
              <h3 className={`px-2.5 pt-3 pb-1 font-medium ${SMALL} ${group === "Overdue" ? "text-bad" : "text-muted"}`}>{group}</h3>
              {inGroup.map((task) => {
                const { el, item } = task;
                return (
                  <div key={keyOf(task)} className="flex items-center rounded-[10px] transition-colors hover:bg-hover">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={item.done}
                      aria-label={`Done: ${item.text}`}
                      disabled={busy || el.locked}
                      onClick={() => void tick(task)}
                      className="grid size-10 shrink-0 place-items-center disabled:opacity-50"
                    >
                      <span
                        className={`grid size-[18px] place-items-center rounded-[6px] border-[1.5px] ${item.done ? "border-ink bg-ink text-on-ink" : "border-muted"}`}
                      >
                        {item.done && <Check size={12} strokeWidth={3} />}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        void goToElement(el);
                      }}
                      className="min-w-0 flex-1 py-2 pr-3 text-left"
                    >
                      <span className={`block truncate ${item.done ? "line-through opacity-50" : ""}`}>{item.text}</span>
                      <span className={`block truncate text-muted ${SMALL}`}>
                        {item.due && `${item.repeat ? "↻ " : ""}${describeDue(item.due, item.time, today, clock).text} · `}
                        {nameOfCanvas(el.canvasId)}
                      </span>
                    </button>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </Dialog>
  );
}
