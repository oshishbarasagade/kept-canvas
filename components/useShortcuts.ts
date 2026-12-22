import { useEffect } from "react";
import { duplicateSelection, moveToLayer, selectAll, selectedElements, toggleLock } from "@/lib/actions";
import { group, ungroup } from "@/lib/arrange";
import { withContents } from "@/lib/frames";
import { isTextField } from "@/lib/platform";
import { moveElement } from "@/lib/resize";
import {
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
import { openOrEdit, saveFiles } from "@/lib/workspace";
import { TOOL_KEYS } from "./Toolbar";

const ARROWS: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

function nudge([dx, dy]: [number, number], step: number) {
  const { selection, elements } = getState();
  const selected = selection.flatMap((id) => elements[id] ?? []);
  const els = withContents(selected, Object.values(elements)).filter((el) => !el.locked);
  commit(Object.fromEntries(els.map((el) => [el.id, moveElement(el, dx * step, dy * step)])));
}

export function useShortcuts() {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
      const { selection, moving } = getState();
      const key = event.key.toLowerCase();
      // AltGr counts as Ctrl + Alt on Windows. Many keyboards need it to type [ and ].
      const altGr = event.getModifierState("AltGraph");
      const mod = (event.ctrlKey || event.metaKey) && !altGr;

      if (mod && key === "f") {
        event.preventDefault();
        return setDialog("search");
      }
      if (isTextField(event.target)) {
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
        else if (key === "a") run(selectAll);
        else if (key === "l" && event.shiftKey) run(toggleLock);
        else if (key === "g") run(event.shiftKey ? ungroup : group);
        else if (key === "d") run(duplicateSelection);
        // Never the browser's own dialog: it would save an empty page.
        else if (key === "s") run(() => void saveFiles(selectedElements()));
        else if (key === "=" || key === "+") run(() => zoomStep(1));
        else if (key === "-") run(() => zoomStep(-1));
        else if (key === "0") run(resetZoom);
        return;
      }
      if (event.altKey && !altGr) return;
      // Enter and arrows belong to a focused button, if there is one.
      const onCanvas = event.target === document.body;
      const arrow = ARROWS[key];

      const tool = event.shiftKey ? undefined : TOOL_KEYS.get(key);

      if (tool) run(tool);
      else if (key === "]") run(() => moveToLayer("front"));
      else if (key === "[") run(() => moveToLayer("back"));
      else if (key === "?") run(() => setDialog("shortcuts"));
      else if (event.shiftKey && event.code === "Digit1") run(zoomToFit);
      else if (key === "delete" || key === "backspace") run(deleteSelection);
      else if (key === "escape") {
        setTool("select");
        select([]);
      } else if (onCanvas && key === "enter" && selection.length === 1) {
        run(() => openOrEdit(selection[0]!));
      } else if (onCanvas && arrow && selection.length) {
        run(() => nudge(arrow, event.shiftKey ? 10 : 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
