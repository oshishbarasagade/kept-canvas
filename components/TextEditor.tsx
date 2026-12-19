import { type CSSProperties, useLayoutEffect, useRef } from "react";
import { FONT, fit, LINE_HEIGHT, NOTE } from "@/lib/measure";
import { endEdit, updateLive, useStore } from "@/lib/store";
import { COLORS, paperOf } from "@/lib/style";

/** A plain text field placed exactly over the note or text being edited. */
export function TextEditor() {
  const id = useStore((s) => s.editingId);
  return id ? <Editor key={id} id={id} /> : null;
}

function Editor({ id }: { id: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const el = useStore((s) => s.elements[id]);
  const { x, y, zoom } = useStore((s) => s.viewport);

  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);

  if (el?.type !== "note" && el?.type !== "text") return null;
  const isNote = el.type === "note";
  const hugging = el.type === "text" && el.autoWidth;
  const inset = isNote ? NOTE.padding : 0;
  const fontSize = el.type === "note" ? NOTE.fontSize : el.fontSize;
  const left = el.x + inset;
  const top = el.y + inset;
  const style: CSSProperties = {
    transform: `translate(${x + left * zoom}px, ${y + top * zoom}px) scale(${zoom})`,
    // Room for the next character, so the text never jumps while typing.
    width: el.width - inset * 2 + (hugging ? fontSize : 0),
    height: el.height - inset * 2,
    fontFamily: FONT,
    fontSize,
    lineHeight: LINE_HEIGHT,
    letterSpacing: 0,
    // Same glyph spacing as on the canvas, so nothing shifts when editing starts.
    textRendering: "geometricPrecision",
    whiteSpace: hugging ? "pre" : "pre-wrap",
    color: el.type === "note" ? paperOf(el).ink : COLORS.ink,
  };

  return (
    <textarea
      ref={ref}
      data-ui
      aria-label={isNote ? "Note" : "Text"}
      value={el.text}
      placeholder={isNote ? "Write a note…" : undefined}
      spellCheck={false}
      onChange={(event) => updateLive({ [id]: fit({ ...el, text: event.target.value }) })}
      onBlur={endEdit}
      className="absolute top-0 left-0 block origin-top-left resize-none overflow-hidden border-0 bg-transparent p-0 break-words outline-none select-text placeholder:text-current placeholder:opacity-40"
      style={style}
    />
  );
}
