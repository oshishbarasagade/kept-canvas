import { Bold, Heading, Link2, List, type LucideIcon } from "lucide-react";
import type { RefObject } from "react";
import { togglePrefix, toggleBold } from "@/lib/rich";
import { endEdit, useStore } from "@/lib/store";
import type { NoteElement } from "@/lib/types";
import { applyTo, selectionOf } from "./TextEditor";

const HEIGHT = 40;

/** Formatting for the note being written, right above it. */
export function NoteBar({ el, field }: { el: NoteElement; field: RefObject<HTMLTextAreaElement | null> }) {
  const { x, y, zoom } = useStore((s) => s.viewport);
  const width = useStore((s) => s.screen.width);
  const above = y + el.y * zoom - HEIGHT - 10;
  // Below the note if there is no room between it and the bar of the app.
  const top = above > 52 ? above : y + (el.y + el.height) * zoom + 10;
  const left = Math.min(Math.max(x + el.x * zoom, 90), Math.max(width - 170, 8));

  const buttons: [string, LucideIcon, () => void][] = [
    ["Bold", Bold, () => applyTo(field.current!, toggleBold(selectionOf(field.current!)))],
    ["Heading", Heading, () => applyTo(field.current!, togglePrefix(selectionOf(field.current!), "# "))],
    ["Bullet list", List, () => applyTo(field.current!, togglePrefix(selectionOf(field.current!), "- "))],
    [
      "Link to a note or canvas",
      Link2,
      () => {
        const { start, end } = selectionOf(field.current!);
        endEdit();
        useStore.setState({ pointing: { id: el.id, start, end } });
      },
    ],
  ];
  return (
    <div
      data-ui
      role="toolbar"
      aria-label="Format"
      // The note keeps the focus, or it would be done.
      onMouseDown={(event) => event.preventDefault()}
      className="absolute top-0 left-0 z-10 flex animate-fade gap-0.5 rounded-[12px] bg-raised p-1 shadow-float"
      style={{ transform: `translate(${left}px, ${top}px)` }}
    >
      {buttons.map(([label, Icon, run]) => (
        <button key={label} type="button" aria-label={label} title={label} onClick={run} className="icon-button">
          <Icon size={16} strokeWidth={1.8} />
        </button>
      ))}
    </div>
  );
}
