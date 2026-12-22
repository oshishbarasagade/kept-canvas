import { type ClipboardEvent, type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { fit, LINE_HEIGHT, TABLE, tableRows } from "@/lib/measure";
import { endEdit, updateLive, useStore } from "@/lib/store";
import { paperOf } from "@/lib/style";
import { useLook } from "./useLook";

const MOST = { rows: 200, columns: 12 };

/** Text fields over the cells of a table. */
export function TableEditor({ id }: { id: string }) {
  const el = useStore((s) => s.elements[id]);
  const { x, y, zoom } = useStore((s) => s.viewport);
  const look = useLook();
  const root = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ row: 0, column: 0 });

  // Also after rows or columns were added, when the next field is new.
  useLayoutEffect(() => {
    root.current?.querySelector<HTMLElement>(`[data-cell="${at.row}-${at.column}"]`)?.focus({ preventScroll: true });
  }, [at]);

  if (el?.type !== "table") return null;
  const { cells } = el;
  const columns = cells[0]!.length;
  const width = el.width / columns;
  const rows = tableRows(el);
  const { ink } = paperOf(el, look);
  // A new column is as wide as the others, so the table grows.
  const save = (next: string[][]) =>
    updateLive({ [id]: fit({ ...el, cells: next, width: width * next[0]!.length }) });

  const addRow = (row: number, column = at.column) => {
    if (cells.length >= MOST.rows) return;
    save(cells.toSpliced(row, 0, Array<string>(columns).fill("")));
    setAt({ row, column });
  };
  const addColumn = () => {
    if (columns >= MOST.columns) return;
    save(cells.map((cellsOfRow) => cellsOfRow.toSpliced(at.column + 1, 0, "")));
    setAt({ row: at.row, column: at.column + 1 });
  };
  const removeRow = () => {
    save(cells.toSpliced(at.row, 1));
    setAt({ ...at, row: Math.max(at.row - 1, 0) });
  };
  const removeColumn = () => {
    save(cells.map((cellsOfRow) => cellsOfRow.toSpliced(at.column, 1)));
    setAt({ ...at, column: Math.max(at.column - 1, 0) });
  };

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (at.row + 1 < cells.length) setAt({ ...at, row: at.row + 1 });
      else addRow(cells.length);
    } else if (event.key === "Tab") {
      event.preventDefault();
      const next = at.row * columns + at.column + (event.shiftKey ? -1 : 1);
      if (next === cells.length * columns) addRow(cells.length, 0);
      else if (next >= 0) setAt({ row: Math.floor(next / columns), column: next % columns });
    }
  }

  /** Cells copied from a spreadsheet fill the cells from here on. */
  function onPaste(event: ClipboardEvent) {
    const text = event.clipboardData.getData("text/plain").replace(/\r\n?/g, "\n").replace(/\n$/, "");
    if (!text.includes("\t")) return;
    event.preventDefault();
    const pasted = text.split("\n").map((line) => line.split("\t"));
    const height = Math.min(Math.max(cells.length, at.row + pasted.length), MOST.rows);
    const wide = Math.min(Math.max(columns, at.column + Math.max(...pasted.map((line) => line.length))), MOST.columns);
    save(
      Array.from({ length: height }, (_, row) =>
        Array.from({ length: wide }, (_, column) => pasted[row - at.row]?.[column - at.column] ?? cells[row]?.[column] ?? ""),
      ),
    );
  }

  const button = "h-7 rounded-[8px] px-2.5 text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-35";
  return (
    <div
      ref={root}
      data-ui
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onBlur={(event) => {
        // Moving from cell to cell is not the end. Neither is another window.
        if (!root.current?.contains(event.relatedTarget) && document.hasFocus()) endEdit();
      }}
    >
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ transform: `translate(${x + el.x * zoom}px, ${y + el.y * zoom}px) scale(${zoom})` }}
      >
        {cells.map((cellsOfRow, row) =>
          cellsOfRow.map((cell, column) => (
            <textarea
              key={`${row}-${column}`}
              data-cell={`${row}-${column}`}
              aria-label={`Row ${row + 1}, column ${column + 1}`}
              value={cell}
              spellCheck={false}
              onFocus={() => (row !== at.row || column !== at.column) && setAt({ row, column })}
              onChange={(event) =>
                save(cells.map((r, i) => (i === row ? r.map((c, k) => (k === column ? event.target.value : c)) : r)))
              }
              className="absolute block resize-none overflow-hidden border-0 bg-transparent break-words whitespace-pre-wrap outline-none select-text focus:shadow-[inset_0_0_0_1.5px_currentColor]"
              style={{
                left: width * column,
                top: rows[row]!.top,
                width,
                height: rows[row]!.height,
                padding: `${TABLE.y}px ${TABLE.x}px`,
                fontFamily: look.font,
                fontSize: look.noteSize,
                fontWeight: row ? 400 : 600,
                lineHeight: LINE_HEIGHT,
                letterSpacing: 0,
                textRendering: "geometricPrecision",
                color: ink,
              }}
            />
          )),
        )}
      </div>
      <div
        role="toolbar"
        aria-label="Table"
        onMouseDown={(event) => event.preventDefault()}
        className="absolute top-0 left-0 z-10 flex animate-fade gap-0.5 rounded-[12px] bg-raised p-1 whitespace-nowrap shadow-float"
        style={{ transform: `translate(${x + el.x * zoom}px, ${y + (el.y + el.height) * zoom + 10}px)` }}
      >
        <button type="button" className={button} onClick={() => addRow(at.row + 1)}>Add row</button>
        <button type="button" className={button} onClick={addColumn}>Add column</button>
        <button type="button" className={button} disabled={cells.length < 2} onClick={removeRow}>Delete row</button>
        <button type="button" className={button} disabled={columns < 2} onClick={removeColumn}>Delete column</button>
      </div>
    </div>
  );
}
