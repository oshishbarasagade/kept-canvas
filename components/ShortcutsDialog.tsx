import { isApple } from "@/lib/platform";
import { Dialog } from "./Dialog";

const mod = isApple ? "⌘" : "Ctrl";

const GROUPS: [string, [string, string][]][] = [
  ["Add", [["Note", "N"], ["Text", "T"], ["Image", "I"], ["Video", "M"], ["Edit text", "Enter"]]],
  [
    "Edit",
    [
      ["Copy, cut, paste", `${mod} C  X  V`],
      ["Duplicate", `${mod} D`],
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
      <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Keyboard shortcuts</h2>
      <div className="mt-4 grid gap-x-10 gap-y-5 sm:grid-cols-2">
        {GROUPS.map(([title, rows]) => (
          <section key={title}>
            <h3 className="mb-1.5 text-[11.5px] font-medium text-muted">{title}</h3>
            <dl>
              {rows.map(([label, keys]) => (
                <div key={label} className="flex h-7 items-center justify-between gap-4">
                  <dt>{label}</dt>
                  <dd className="text-[12px] whitespace-pre text-muted">{keys}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
