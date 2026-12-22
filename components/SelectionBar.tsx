import {
  BringToFront,
  CopyPlus,
  Download,
  ExternalLink,
  Lock,
  LockOpen,
  type LucideIcon,
  Pause,
  Pencil,
  Play,
  SendToBack,
  Trash2,
} from "lucide-react";
import { type MouseEvent, useState } from "react";
import { colorSelection, duplicateSelection, moveToLayer, openLink, toggleLock } from "@/lib/actions";
import { toggleAudio } from "@/lib/audio";
import { beginEdit, deleteSelection, useStore } from "@/lib/store";
import { PAPER, swatchOf } from "@/lib/style";
import { type CanvasElement, isColored, NOTE_COLORS, type Rect } from "@/lib/types";
import { saveFiles, saveLabel } from "@/lib/workspace";
import { Swatch } from "./Swatch";
import { useLook } from "./useLook";

const TOP_BAR = 48;
const BUTTON = 32;

type Action = { label: string; key?: string; icon: LucideIcon; run: () => void };

const ACTIONS: Action[] = [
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
  const look = useLook();
  const playing = useStore((s) => s.audio?.id === els[0]?.id && !!s.audio?.playing);
  const first = els.find(isColored);
  const allLocked = els.every((el) => el.locked);
  const canColor = !!first && !allLocked && els.every(isColored);
  const picking = coloring && canColor;

  // Cards have buttons of their own. Here they are again, for the keyboard.
  const single = els.length === 1 ? els[0] : undefined;
  const own: Action[] = [];
  if (single?.type === "link") {
    own.push({ label: "Open link", icon: ExternalLink, run: () => void openLink(single.url) });
    if (!allLocked) own.push({ label: "Edit link", icon: Pencil, run: () => beginEdit(single.id) });
  } else if (single?.type === "audio") {
    const label = playing ? "Pause audio" : "Play audio";
    own.push({ label, icon: playing ? Pause : Play, run: () => void toggleAudio(single) });
  }
  const save = saveLabel(els);
  if (save) own.push({ label: save, key: "Ctrl S", icon: Download, run: () => void saveFiles(els) });
  const lock: Action = {
    label: allLocked ? "Unlock" : "Lock",
    key: "Ctrl Shift L",
    icon: allLocked ? LockOpen : Lock,
    run: toggleLock,
  };
  const actions = allLocked ? [...own, lock] : [...own, ...ACTIONS.slice(0, -1), lock, ...ACTIONS.slice(-1)];

  const count = picking ? NOTE_COLORS.length : actions.length + (canColor ? 1 : 0);
  const width = count * BUTTON + 8;
  const left = frame.x + frame.width / 2 - width / 2;
  const roomAbove = frame.y - 54 > TOP_BAR;
  const x = Math.max(76, Math.min(left, screen.width - width - 12));
  const below = frame.y + frame.height + 14;
  const roomBelow = below > TOP_BAR && below + 40 < screen.height - 56;
  const y = roomAbove ? frame.y - 54 : roomBelow ? below : Math.max(frame.y, TOP_BAR) + 12;
  const tip = `tip left-1/2 -translate-x-1/2 ${roomAbove ? "bottom-full mb-2.5" : "top-full mt-2.5"}`;
  const color = first?.color ?? "paper";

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
              colorSelection(name);
              setColoring(false);
            }}
            className="group grid size-8 place-items-center rounded-[8px]"
          >
            <Swatch fill={swatchOf(first.type, name, look)} active={name === color} />
          </button>
        ))
      ) : (
        <>
          {canColor && (
            <button
              type="button"
              aria-label="Colour"
              onMouseDown={keepFocus}
              onClick={() => setColoring(true)}
              className="icon-button has-tip group relative !size-8"
            >
              <Swatch fill={swatchOf(first.type, color, look)} />
              <span className={tip} aria-hidden>
                Colour
              </span>
            </button>
          )}
          {actions.map(({ label, key, icon: Icon, run }) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              onMouseDown={keepFocus}
              onClick={run}
              className="icon-button has-tip relative !size-8"
            >
              <Icon size={15} strokeWidth={1.7} />
              <span className={tip} aria-hidden>
                {label} {key && <kbd>{key}</kbd>}
              </span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
