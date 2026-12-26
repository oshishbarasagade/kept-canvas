import {
  AudioLines,
  Frame,
  Hourglass,
  Image,
  LayoutDashboard,
  Link,
  ListTodo,
  type LucideIcon,
  MoveUpRight,
  Pencil,
  Smile,
  Square,
  Table,
  StickyNote,
  Trash2,
  Type,
  Video,
  Target,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { nameOfCanvas, setDialog, toast } from "@/lib/store";
import { wordsOf } from "@/lib/rich";
import type { CanvasElement, TrashRow } from "@/lib/types";
import { deleteFromTrash, loadTrash, restoreFromTrash } from "@/lib/workspace";
import { Dialog } from "./Dialog";

export const KINDS: Record<CanvasElement["type"], [string, LucideIcon]> = {
  note: ["Note", StickyNote],
  text: ["Text", Type],
  todo: ["To-do list", ListTodo],
  image: ["Image", Image],
  video: ["Video", Video],
  audio: ["Audio", AudioLines],
  shape: ["Shape", Square],
  arrow: ["Arrow", MoveUpRight],
  draw: ["Drawing", Pencil],
  frame: ["Frame", Frame],
  link: ["Link", Link],
  table: ["Table", Table],
  board: ["Canvas", LayoutDashboard],
  emoji: ["Emoji", Smile],
  countdown: ["Countdown", Hourglass],
  money: ["Money", Wallet],
  plan: ["Habits", Target],
};

const when = (time: number) =>
  new Date(time).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Opens the trash. */
export function TrashButton() {
  return (
    <button
      type="button"
      aria-label="Trash"
      onClick={() => setDialog("trash")}
      className="icon-button has-tip fixed bottom-[max(14px,env(safe-area-inset-bottom))] left-[max(12px,env(safe-area-inset-left))] z-20 !size-9 !rounded-[11px] bg-surface shadow-float"
    >
      <Trash2 size={16} strokeWidth={1.7} />
      <span className="tip top-1/2 left-full ml-3 -translate-y-1/2" aria-hidden>
        Trash
      </span>
    </button>
  );
}

export function TrashDialog({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<TrashRow[] | null>(null);
  const [emptying, setEmptying] = useState(false);

  useEffect(() => {
    loadTrash().then(setRows, () => {
      onClose();
      toast("The trash couldn’t be opened.");
    });
  }, [onClose]);

  async function remove(ids: string[]) {
    try {
      await deleteFromTrash(ids);
      setRows((list) => list && list.filter((row) => !ids.includes(row.id)));
    } catch {
      toast("The items couldn’t be deleted.");
    }
    setEmptying(false);
  }

  const link = "h-8 rounded-[9px] px-3 font-medium transition-colors hover:bg-hover";
  return (
    <Dialog label="Trash" onClose={onClose} className="m-auto w-[460px] p-5">
      <div className="flex h-8 items-center justify-between gap-3">
        <h2 className="text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em]">Trash</h2>
        <div className="flex items-center gap-1">
          {!!rows?.length && !emptying && (
            <button type="button" className={`${link} text-bad`} onClick={() => setEmptying(true)}>
              Empty trash
            </button>
          )}
          <button type="button" aria-label="Close" onClick={onClose} className="icon-button">
            <X size={16} strokeWidth={1.7} />
          </button>
        </div>
      </div>
      {emptying && rows && (
        <div role="alert" className="mt-3 rounded-[11px] bg-well p-3">
          <p>
            Delete {rows.length === 1 ? "this item" : `these ${rows.length} items`} for good? This can’t be undone.
          </p>
          <div className="mt-2 flex justify-end gap-1">
            <button type="button" className={link} onClick={() => setEmptying(false)}>
              Cancel
            </button>
            <button type="button" className={`${link} text-bad`} onClick={() => void remove(rows.map((row) => row.id))}>
              Delete for good
            </button>
          </div>
        </div>
      )}
      {rows && !rows.length && (
        <p className="py-12 text-center text-muted">The trash is empty. What you delete on a canvas lands here.</p>
      )}
      <ul className="mt-3 max-h-[min(420px,60dvh)] overflow-y-auto">
        {rows?.map((row) => {
          const { element, deletedAt } = row;
          const [kind, Icon] = KINDS[element.type];
          const canvas = nameOfCanvas(element.canvasId);
          const name = (element.type === "board" && nameOfCanvas(element.target)) || wordsOf(element).trim().split("\n")[0] || kind;
          return (
            <li key={row.id} className="flex h-[52px] items-center gap-3 rounded-[10px] px-1">
              <span className="grid size-9 shrink-0 place-items-center rounded-[9px] bg-well text-muted">
                <Icon size={16} strokeWidth={1.7} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate">{name}</p>
                <p className="truncate text-[calc(11.5px*var(--text))] text-muted">
                  {[canvas, when(deletedAt)].filter(Boolean).join(" · ")}
                </p>
              </div>
              <button
                type="button"
                className={link}
                onClick={() => {
                  onClose();
                  restoreFromTrash(row).catch(() => toast("The item couldn’t be restored."));
                }}
              >
                Restore
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
