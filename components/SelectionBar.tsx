import { BringToFront, CopyPlus, type LucideIcon, SendToBack, Trash2 } from "lucide-react";
import { type MouseEvent, useState } from "react";
import { colorNotes, duplicateSelection, moveToLayer } from "@/lib/actions";
import { deleteSelection, useStore } from "@/lib/store";
import { PAPER } from "@/lib/style";
import { type CanvasElement, NOTE_COLORS, type Rect } from "@/lib/types";

const TOP_BAR = 48;
const BUTTON = 32;

const ACTIONS: { label: string; key: string; icon: LucideIcon; run: () => void }[] = [
  { label: "Bring to front", key: "]", icon: BringToFront, run: () => moveToLayer("front") },
  { label: "Send to back", key: "[", icon: SendToBack, run: () => moveToLayer("back") },
  { label: "Duplicate", key: "Ctrl D", icon: CopyPlus, run: duplicateSelection },
  { label: "Delete", key: "Del", icon: Trash2, run: deleteSelection },
];

const keepFocus = (event: MouseEvent) => event.preventDefault();

/** Actions for the selected items. Sits above them, else below, else inside at the top. */
export function SelectionBar({ els, frame }: { els: CanvasElement[]; frame: Rect }) {
  const screen = useStore((s) => s.screen);
  const [coloring, setColoring] = useState(false);
  const notes = els.flatMap((el) => (el.type === "note" ? [el] : []));
  const onlyNotes = notes.length === els.length;
  const picking = coloring && onlyNotes;

  const count = picking ? NOTE_COLORS.length : ACTIONS.length + (onlyNotes ? 1 : 0);
  const width = count * BUTTON + 8;
  const left = frame.x + frame.width / 2 - width / 2;
  const roomAbove = frame.y - 54 > TOP_BAR;
  const x = Math.max(76, Math.min(left, screen.width - width - 12));
  const below = frame.y + frame.height + 14;
  const roomBelow = below > TOP_BAR && below + 40 < screen.height - 56;
  const y = roomAbove ? frame.y - 54 : roomBelow ? below : Math.max(frame.y, TOP_BAR) + 12;
  const tip = `tip left-1/2 -translate-x-1/2 ${roomAbove ? "bottom-full mb-2.5" : "top-full mt-2.5"}`;
  const color = notes[0]?.color ?? "paper";

  return (
    <div
      data-ui
      role="toolbar"
      aria-label="Selected items"
      className="absolute top-0 left-0 z-10 flex animate-fade rounded-[12px] bg-surface p-1 shadow-chip"
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      {picking ? (
        NOTE_COLORS.map((name) => (
          <button
            key={name}
            type="button"
            aria-label={PAPER[name].label}
            aria-pressed={name === color}
            onMouseDown={keepFocus}
            onClick={() => {
              colorNotes(name);
              setColoring(false);
            }}
            className="group grid size-8 place-items-center rounded-[8px]"
          >
            <Swatch fill={PAPER[name].fill} active={name === color} />
          </button>
        ))
      ) : (
        <>
          {onlyNotes && (
            <button
              type="button"
              aria-label="Note colour"
              onMouseDown={keepFocus}
              onClick={() => setColoring(true)}
              className="icon-button has-tip group relative !w-8"
            >
              <Swatch fill={PAPER[color].fill} />
              <span className={tip} aria-hidden>
                Colour
              </span>
            </button>
          )}
          {ACTIONS.map(({ label, key, icon: Icon, run }) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              onMouseDown={keepFocus}
              onClick={run}
              className="icon-button has-tip relative !w-8"
            >
              <Icon size={15} strokeWidth={1.7} />
              <span className={tip} aria-hidden>
                {label} <kbd>{key}</kbd>
              </span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

const Swatch = ({ fill, active }: { fill: string; active?: boolean }) => (
  <span
    className={`size-[15px] rounded-full ring-1 transition-transform duration-100 group-hover:scale-110 ${
      active ? "outline-[1.5px] outline-offset-[2.5px] outline-ink ring-transparent" : "ring-white/20"
    }`}
    style={{ background: fill }}
  />
);
