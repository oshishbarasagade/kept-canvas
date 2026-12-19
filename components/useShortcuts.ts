import { useEffect } from "react";
import { duplicateSelection, moveToLayer } from "@/lib/actions";
import {
  beginEdit,
  commit,
  deleteSelection,
  endEdit,
  getState,
  redo,
  resetZoom,
  select,
  setDialog,
  setTool,
  undo,
  zoomStep,
  zoomToFit,
} from "@/lib/store";
import { pickMedia } from "./pickMedia";

const ARROWS: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

function nudge([dx, dy]: [number, number], step: number) {
  const { selection, elements } = getState();
  const els = selection.flatMap((id) => elements[id] ?? []);
  commit(Object.fromEntries(els.map((el) => [el.id, { ...el, x: el.x + dx * step, y: el.y + dy * step }])));
}

export function useShortcuts() {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
      const { selection, elements, moving } = getState();
      const key = event.key.toLowerCase();
      // AltGr counts as Ctrl + Alt on Windows. Many keyboards need it to type [ and ].
      const altGr = event.getModifierState("AltGraph");
      const mod = (event.ctrlKey || event.metaKey) && !altGr;

      if (mod && key === "f") {
        event.preventDefault();
        return setDialog("search");
      }
      if ((event.target as HTMLElement).closest?.("input, textarea")) {
        if (key === "escape") endEdit();
        return;
      }
      if (moving) return;

      const run = (action: () => void) => {
        event.preventDefault();
        action();
      };
      if (mod) {
        if (key === "z") run(event.shiftKey ? redo : undo);
        else if (key === "y") run(redo);
        else if (key === "a") run(() => select(Object.keys(elements)));
        else if (key === "d") run(duplicateSelection);
        else if (key === "=" || key === "+") run(() => zoomStep(1));
        else if (key === "-") run(() => zoomStep(-1));
        else if (key === "0") run(resetZoom);
        return;
      }
      if (event.altKey && !altGr) return;
      // Enter and arrows belong to a focused button, if there is one.
      const onCanvas = event.target === document.body;
      const arrow = ARROWS[key];

      if (key === "v") run(() => setTool("select"));
      else if (key === "n") run(() => setTool("note"));
      else if (key === "t") run(() => setTool("text"));
      else if (key === "i") run(() => pickMedia("image"));
      else if (key === "m") run(() => pickMedia("video"));
      else if (key === "]") run(() => moveToLayer("front"));
      else if (key === "[") run(() => moveToLayer("back"));
      else if (key === "?") run(() => setDialog("shortcuts"));
      else if (event.shiftKey && event.code === "Digit1") run(zoomToFit);
      else if (key === "delete" || key === "backspace") run(deleteSelection);
      else if (key === "escape") {
        setTool("select");
        select([]);
      } else if (onCanvas && key === "enter" && selection.length === 1) {
        run(() => beginEdit(selection[0]!));
      } else if (onCanvas && arrow && selection.length) {
        run(() => nudge(arrow, event.shiftKey ? 10 : 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
