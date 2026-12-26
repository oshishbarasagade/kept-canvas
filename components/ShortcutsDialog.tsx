import { isApple } from "@/lib/platform";
import { Dialog } from "./Dialog";

const mod = isApple ? "⌘" : "Ctrl";

const GROUPS: [string, [string, string][]][] = [
  [
    "Tools",
    [
      ["Select", "V"],
      ["Note, text, to-do", "N  T  K"],
      ["Emojis", "E"],
      ["Table, canvas", "G  B"],
      ["Kanban, countdown, money", "Q  C  W"],
      ["Habits and goals", "H"],
      ["Open a PDF", "P"],
      ["Image, video, audio", "I  M  U"],
      ["Shape, arrow", "R  A"],
      ["Draw, frame", "D  F"],
      ["Link, screenshot", "L  S"],
      ["Edit text", "Enter"],
    ],
  ],
  [
    "Edit",
    [
      ["Copy, cut, paste", `${mod} C  X  V`],
      ["Duplicate", `${mod} D`],
      ["Save image, video, audio", `${mod} S`],
      ["Undo", `${mod} Z`],
      ["Redo", `${mod} Shift Z`],
      ["Delete", "Del"],
    ],
  ],
  [
    "Arrange",
    [
      ["Select several", "Drag or Shift click"],
      ["Select all", `${mod} A`],
      ["Move without snapping", `${mod} drag`],
      ["Nudge", "Arrow keys"],
      ["Front, back", "]  ["],
      ["Group, ungroup", `${mod} G, Shift G`],
      ["Lock, unlock", `${mod} Shift L`],
    ],
  ],
  [
    "View",
    [
      ["Pan", "Scroll or Space drag"],
      ["Zoom", `${mod} scroll`],
      ["Fit to screen", "Shift 1"],
      ["Zoom to 100%", `${mod} 0`],
      ["Search notes", `${mod} F`],
    ],
  ],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog label="Keyboard shortcuts" onClose={onClose} className="m-auto w-[560px] p-6">
      <h2 className="text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em]">Keyboard shortcuts</h2>
      <div className="mt-4 grid gap-x-10 gap-y-5 sm:grid-cols-2">
        {GROUPS.map(([title, rows]) => (
          <section key={title}>
            <h3 className="mb-1.5 text-[calc(11.5px*var(--text))] font-medium text-muted">{title}</h3>
            <dl>
              {rows.map(([label, keys]) => (
                <div key={label} className="flex h-7 items-center justify-between gap-4">
                  <dt>{label}</dt>
                  <dd className="text-[calc(12px*var(--text))] whitespace-pre text-muted">{keys}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
