import { type CSSProperties, useLayoutEffect, useRef } from "react";
import { FRAME_TITLE } from "@/lib/hit";
import { ARROW_TEXT, arrowLabel, fit, LINE_HEIGHT, noteFont, notePadding, TODO, todoTextWidth } from "@/lib/measure";
import { continueList, type Selection, toggleBold } from "@/lib/rich";
import { endEdit, updateLive, useStore } from "@/lib/store";
import { frameOf, lineColor, paperOf } from "@/lib/style";
import { editTodo } from "@/lib/todo";
import { textOf } from "@/lib/types";
import { NoteBar } from "./NoteBar";
import { TableEditor } from "./TableEditor";
import { useLook } from "./useLook";

/** A plain text field placed exactly over the note or text being edited. */
export function TextEditor() {
  const id = useStore((s) => s.editingId);
  const type = useStore((s) => id && s.elements[id]?.type);
  if (!id) return null;
  return type === "table" ? <TableEditor key={id} id={id} /> : <Editor key={id} id={id} />;
}

/** Puts changed text into a field the way typing does, so that the browser can undo it. */
export function applyTo(field: HTMLTextAreaElement, next: Selection) {
  field.focus({ preventScroll: true });
  field.select();
  document.execCommand(next.text ? "insertText" : "delete", false, next.text);
  field.setSelectionRange(next.start, next.end);
}

export const selectionOf = (field: HTMLTextAreaElement): Selection => ({
  text: field.value,
  start: field.selectionStart,
  end: field.selectionEnd,
});

function Editor({ id }: { id: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const look = useLook();
  const el = useStore((s) => s.elements[id]);
  const origin = useRef(el?.type === "todo" ? el.items : []);
  const { x, y, zoom } = useStore((s) => s.viewport);

  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);

  if (el?.type !== "note" && el?.type !== "text" && el?.type !== "frame" && el?.type !== "todo" && el?.type !== "arrow") {
    return null;
  }
  const isNote = el.type === "note";
  const isFrame = el.type === "frame";
  const hugging = el.type === "text" && el.autoWidth;
  const isTodo = el.type === "todo";
  const isArrow = el.type === "arrow";
  // An empty arrow gets room for a few letters.
  const label = isArrow ? arrowLabel({ ...el, text: el.text || "Text" }) : null;
  const inset = el.type === "note" ? notePadding(el) : isTodo ? TODO.padding : 0;
  const indent = isTodo ? TODO.box : 0;
  const fontSize = el.type === "text" ? el.fontSize : el.type === "note" ? noteFont(el) : isFrame ? 13 : isArrow ? ARROW_TEXT : look.noteSize;
  const left = label ? label.x - 8 : el.x + (isFrame ? 2 : inset + indent);
  const top = label ? label.y + 3 : isFrame ? el.y - FRAME_TITLE + 2 : el.y + inset;
  const style: CSSProperties = {
    transform: `translate(${x + left * zoom}px, ${y + top * zoom}px) scale(${zoom})`,
    // Room for the next character, so the text never jumps while typing.
    width: label
      ? label.width + 16
      : isTodo
        ? todoTextWidth(el)
        : Math.max(el.width - inset * 2 - indent + (hugging ? fontSize : 0), isFrame ? 160 : 0),
    height: label ? label.height - 6 : isFrame ? FRAME_TITLE - 4 : el.height - inset * 2,
    ...(label && { textAlign: "center", background: look.background, borderRadius: 6 }),
    fontFamily: look.font,
    fontSize,
    lineHeight: isTodo ? TODO.lineHeight : LINE_HEIGHT,
    letterSpacing: 0,
    // Same glyph spacing as on the canvas, so nothing shifts when editing starts.
    textRendering: "geometricPrecision",
    whiteSpace: hugging || isFrame || isArrow ? "pre" : "pre-wrap",
    color:
      el.type === "note" || el.type === "todo"
        ? paperOf(el, look).ink
        : el.type === "frame"
          ? frameOf(el, look).title
          : lineColor(el.color, look),
  };

  function change(value: string) {
    if (el?.type === "frame") updateLive({ [id]: { ...el, title: value.replace(/\n/g, " ").slice(0, 200) } });
    else if (el?.type === "arrow") {
      const { text: _, ...plain } = el;
      const text = value.replace(/\n/g, " ").slice(0, 200);
      updateLive({ [id]: text ? { ...plain, text } : plain });
    }
    else if (el?.type === "todo") {
      updateLive({ [id]: fit({ ...el, items: editTodo(el.items, value, origin.current) }) });
    } else if (el?.type === "note" || el?.type === "text") updateLive({ [id]: fit({ ...el, text: value }) });
  }

  return (
    <>
    <textarea
      ref={ref}
      data-ui
      aria-label={isNote ? "Note" : isFrame ? "Frame title" : isTodo ? "Tasks" : isArrow ? "Arrow text" : "Text"}
      value={el.type === "note" || el.type === "text" ? el.text : textOf(el)}
      placeholder={isNote ? "Write a note…" : isTodo ? "Add a task…" : isArrow ? "Text" : undefined}
      spellCheck={false}
      onChange={(event) => change(event.target.value)}
      onKeyDown={(event) => {
        const field = event.currentTarget;
        if ((isFrame || isArrow) && event.key === "Enter") return field.blur();
        if (!isNote || event.nativeEvent.isComposing) return;
        const next =
          event.key === "Enter" && !event.shiftKey
            ? continueList(selectionOf(field))
            : event.key.toLowerCase() === "b" && (event.ctrlKey || event.metaKey)
              ? toggleBold(selectionOf(field))
              : null;
        if (!next) return;
        event.preventDefault();
        applyTo(field, next);
      }}
      onBlur={endEdit}
      className="absolute top-0 left-0 block origin-top-left resize-none overflow-hidden border-0 bg-transparent p-0 break-words outline-none select-text placeholder:text-current placeholder:opacity-40"
      style={style}
    />
    {el.type === "note" && <NoteBar el={el} field={ref} />}
    </>
  );
}
