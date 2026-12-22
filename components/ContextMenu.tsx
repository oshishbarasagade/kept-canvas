import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { duplicateSelection, moveToLayer, selectAll, selectedElements, toggleLock, unlockAll } from "@/lib/actions";
import { canTidyPhotos, group, isGroup, tidyPhotos, tidyUp, ungroup } from "@/lib/arrange";
import { pasteFromMenu, runCopy } from "@/lib/clipboard";
import { isApple } from "@/lib/platform";
import { deleteSelection, getState, setDialog, useStore, zoomToFit } from "@/lib/store";
import { canKeep, type Point } from "@/lib/types";
import { keepForLater } from "@/lib/unsorted";
import { saveFiles, saveLabel } from "@/lib/workspace";

type Entry = { label: string; keys?: string; run: () => void; danger?: boolean } | "line";

const mod = (key: string) => (isApple ? `⌘${key}` : `Ctrl ${key}`);

function entriesFor(at: Point): Entry[] {
  const els = selectedElements();
  const paste: Entry = { label: "Paste", keys: mod("V"), run: () => void pasteFromMenu(at) };
  if (!els.length) {
    if (!Object.keys(getState().elements).length) return [paste];
    return [
      paste,
      "line",
      { label: "Select all", keys: mod("A"), run: selectAll },
      { label: "Fit to screen", keys: "Shift 1", run: zoomToFit },
      ...(canTidyPhotos() ? [{ label: "Tidy up all photos", run: tidyPhotos }] : []),
      ...(Object.values(getState().elements).some((el) => el.locked)
        ? [{ label: "Unlock all", run: unlockAll }]
        : []),
    ];
  }
  const save = saveLabel(els);
  const several = els.filter((el) => !el.locked).length > 1;
  const locked = els.every((el) => el.locked);
  const lock: Entry = { label: locked ? "Unlock" : "Lock", keys: isApple ? "⇧⌘L" : "Ctrl Shift L", run: toggleLock };
  return [
    ...(save
      ? ([{ label: save, keys: mod("S"), run: () => void saveFiles(els) }, "line"] satisfies Entry[])
      : []),
    { label: "Copy", keys: mod("C"), run: () => runCopy("copy") },
    ...(locked ? [] : [{ label: "Cut", keys: mod("X"), run: () => runCopy("cut") }]),
    paste,
    { label: "Duplicate", keys: mod("D"), run: duplicateSelection },
    "line",
    ...(locked
      ? [lock]
      : ([
          { label: "Bring to front", keys: "]", run: () => moveToLayer("front") },
          { label: "Send to back", keys: "[", run: () => moveToLayer("back") },
          ...(several
            ? [
                { label: "Tidy up", run: tidyUp },
                isGroup(els)
                  ? { label: "Ungroup", keys: isApple ? "⇧⌘G" : "Ctrl Shift G", run: ungroup }
                  : { label: "Group", keys: mod("G"), run: group },
              ]
            : []),
          { label: "Labels", run: () => setDialog("labels") },
          ...(els.some((el) => canKeep(el) && !el.locked)
            ? [{ label: "Move to Unsorted", run: () => keepForLater(els) }]
            : []),
          lock,
          "line",
          { label: "Delete", keys: "Del", run: deleteSelection, danger: true },
        ] satisfies Entry[])),
  ];
}

/** Menu for a right click on the canvas, or a long press on touch screens. */
export function ContextMenu() {
  const at = useStore((s) => s.menu);
  return at ? <Menu key={`${at.x},${at.y}`} at={at} /> : null;
}

function Menu({ at }: { at: Point }) {
  const ref = useRef<HTMLDivElement>(null);
  const [entries] = useState(() => entriesFor(at));
  const [place, setPlace] = useState(at);

  useLayoutEffect(() => {
    // Opens to the other side where the window ends.
    const { offsetWidth: width, offsetHeight: height } = ref.current!;
    setPlace({
      x: at.x + width > innerWidth - 8 ? Math.max(at.x - width, 8) : at.x,
      y: Math.max(Math.min(at.y, innerHeight - height - 8), 8),
    });
    ref.current!.focus();
  }, [at]);

  useEffect(() => {
    const close = () => useStore.setState({ menu: null });
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("wheel", close, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("wheel", close, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, []);

  function onKeyDown(event: React.KeyboardEvent) {
    event.stopPropagation();
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      return useStore.setState({ menu: null });
    }
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const buttons = [...ref.current!.querySelectorAll("button")];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = index < 0 ? (step > 0 ? 0 : -1) : (index + step) % buttons.length;
    buttons.at(next)?.focus();
  }

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Actions"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
      className="fixed top-0 left-0 z-50 w-[212px] animate-fade rounded-[12px] bg-raised p-1.5 shadow-panel outline-none"
      style={{ transform: `translate(${place.x}px, ${place.y}px)` }}
    >
      {entries.map((entry, i) =>
        entry === "line" ? (
          <div key={i} role="separator" className="mx-2 my-1 h-px bg-line" />
        ) : (
          <button
            key={entry.label}
            type="button"
            role="menuitem"
            onClick={() => {
              useStore.setState({ menu: null });
              entry.run();
            }}
            className={`flex h-[var(--row)] w-full items-center justify-between gap-4 rounded-[7px] px-2.5 text-left outline-none hover:bg-hover focus-visible:bg-hover ${
              entry.danger ? "text-bad" : ""
            }`}
          >
            {entry.label}
            {entry.keys && (
              <span className="text-[calc(11.5px*var(--text))] text-faint pointer-coarse:hidden">
                {entry.keys}
              </span>
            )}
          </button>
        ),
      )}
    </div>
  );
}
