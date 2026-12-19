import { type CSSProperties, useLayoutEffect, useRef } from "react";
import { FRAME_TITLE } from "@/lib/hit";
import { fit, LINE_HEIGHT, NOTE } from "@/lib/measure";
import { endEdit, updateLive, useStore } from "@/lib/store";
import { paperOf } from "@/lib/style";
import { useLook } from "./useLook";

/** A plain text field placed exactly over the note or text being edited. */
export function TextEditor() {
  const id = useStore((s) => s.editingId);
  return id ? <Editor key={id} id={id} /> : null;
}

function Editor({ id }: { id: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const look = useLook();
  const el = useStore((s) => s.elements[id]);
  const { x, y, zoom } = useStore((s) => s.viewport);

  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);

  if (el?.type !== "note" && el?.type !== "text" && el?.type !== "frame") return null;
  const isNote = el.type === "note";
  const isFrame = el.type === "frame";
  const hugging = el.type === "text" && el.autoWidth;
  const inset = isNote ? NOTE.padding : 0;
  const fontSize = el.type === "text" ? el.fontSize : isNote ? look.noteSize : 13;
  const left = el.x + (isFrame ? 2 : inset);
  const top = isFrame ? el.y - FRAME_TITLE + 2 : el.y + inset;
  const style: CSSProperties = {
    transform: `translate(${x + left * zoom}px, ${y + top * zoom}px) scale(${zoom})`,
    // Room for the next character, so the text never jumps while typing.
    width: Math.max(el.width - inset * 2 + (hugging ? fontSize : 0), isFrame ? 160 : 0),
    height: isFrame ? FRAME_TITLE - 4 : el.height - inset * 2,
    fontFamily: look.font,
    fontSize,
    lineHeight: LINE_HEIGHT,
    letterSpacing: 0,
    // Same glyph spacing as on the canvas, so nothing shifts when editing starts.
    textRendering: "geometricPrecision",
    whiteSpace: hugging || isFrame ? "pre" : "pre-wrap",
    color: el.type === "note" ? paperOf(el, look).ink : look.ink,
  };

  function change(value: string) {
    if (el?.type === "frame") updateLive({ [id]: { ...el, title: value.replace(/\n/g, " ").slice(0, 200) } });
    else if (el?.type === "note" || el?.type === "text") updateLive({ [id]: fit({ ...el, text: value }) });
  }

  return (
    <textarea
      ref={ref}
      data-ui
      aria-label={isNote ? "Note" : isFrame ? "Frame title" : "Text"}
      value={el.type === "frame" ? el.title : el.text}
      placeholder={isNote ? "Write a note…" : undefined}
      spellCheck={false}
      onChange={(event) => change(event.target.value)}
      onKeyDown={(event) => {
        if (isFrame && event.key === "Enter") event.currentTarget.blur();
      }}
      onBlur={endEdit}
      className="absolute top-0 left-0 block origin-top-left resize-none overflow-hidden border-0 bg-transparent p-0 break-words outline-none select-text placeholder:text-current placeholder:opacity-40"
      style={style}
    />
  );
}
