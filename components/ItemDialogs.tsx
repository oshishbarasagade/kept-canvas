import { FileText, LayoutDashboard, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { linkNote, setDue, toggleLabel } from "@/lib/actions";
import { dayOf } from "@/lib/dates";
import { wordsOf } from "@/lib/rich";
import { beginEdit, nameOfCanvas, useStore } from "@/lib/store";
import { PAPER } from "@/lib/style";
import { type CanvasElement, type Label, NOTE_COLORS, type NoteColor } from "@/lib/types";
import { addBoard, allTexts, freeName } from "@/lib/workspace";
import { Dialog } from "./Dialog";
import { Swatch } from "./Swatch";

const FIELD =
  "h-9 w-full rounded-[9px] bg-well px-3 ring-1 ring-tint/[0.09] transition-shadow outline-none ring-inset select-text placeholder:text-faint focus:ring-tint/30";
const HEADING = "text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em]";
const ROW = "flex h-9 w-full items-center gap-2.5 rounded-[9px] px-2.5 text-left transition-colors hover:bg-hover";
const MAIN = "h-9 shrink-0 rounded-[9px] bg-ink px-4 font-medium text-on-ink transition-opacity hover:opacity-90 disabled:opacity-40";

/** Adds a card that opens a new canvas, or one that is there. */
export function BoardDialog() {
  const { at } = useStore((s) => s.boarding)!;
  const others = useStore(useShallow((s) => s.canvases.filter((c) => c.id !== s.canvasId)));
  const [name, setName] = useState("");
  const close = () => useStore.setState({ boarding: null });
  const add = (target?: string) => {
    close();
    addBoard(at, name.trim(), target);
  };
  return (
    <Dialog label="Add canvas" onClose={close} className="m-auto w-[360px] p-5">
      <h2 className={HEADING}>Add canvas</h2>
      <p className="mt-1 text-muted">A card that opens a canvas of its own.</p>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          autoFocus
          aria-label="Name of the new canvas"
          value={name}
          maxLength={60}
          placeholder={freeName()}
          onChange={(event) => setName(event.target.value)}
          className={FIELD}
        />
        <button type="submit" className={MAIN}>
          Create
        </button>
      </form>
      {others.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 text-[calc(11.5px*var(--text))] font-medium text-muted">Or use an existing one</h3>
          <ul className="-mx-2 max-h-[200px] overflow-y-auto">
            {others.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => add(c.id)} className={ROW}>
                  <LayoutDashboard size={15} strokeWidth={1.7} className="shrink-0 text-muted" />
                  <span className="truncate">{c.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}

/** Chooses what a link inside a note leads to. */
export function PointDialog() {
  const pointing = useStore((s) => s.pointing)!;
  const canvases = useStore((s) => s.canvases);
  const [items, setItems] = useState<CanvasElement[]>([]);
  const [query, setQuery] = useState("");
  const close = () => useStore.setState({ pointing: null });

  useEffect(() => {
    allTexts().then(setItems, () => {});
  }, []);

  const needle = query.trim().toLowerCase();
  const nameOf = (el: CanvasElement) => wordsOf(el).trim().split("\n")[0]!.replace(/^• /, "");
  const found = [
    ...canvases.map((c) => ({ key: c.id, name: c.name, place: "Canvas", target: { canvasId: c.id } })),
    ...items
      .filter((el) => el.id !== pointing.id && nameOf(el))
      .map((el) => ({
        key: el.id,
        name: nameOf(el),
        place: nameOfCanvas(el.canvasId) ?? "",
        target: { canvasId: el.canvasId, itemId: el.id },
      })),
  ]
    .filter((entry) => entry.name.toLowerCase().includes(needle))
    .slice(0, 50);

  function choose(entry: (typeof found)[number] | undefined) {
    if (!entry) return;
    close();
    linkNote(pointing, entry.name, entry.target);
    // Goes on writing, once the dialog has given the focus back.
    requestAnimationFrame(() => beginEdit(pointing.id));
  }

  return (
    <Dialog label="Link to a note or canvas" onClose={close} className="m-auto w-[400px] p-5">
      <h2 className={HEADING}>Link to a note or canvas</h2>
      <input
        autoFocus
        aria-label="Search notes and canvases"
        placeholder="Search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && choose(found[0])}
        className={`${FIELD} mt-4`}
      />
      <ul className="-mx-2 mt-2 h-[min(300px,45dvh)] overflow-y-auto">
        {found.map((entry) => (
          <li key={entry.key}>
            <button type="button" onClick={() => choose(entry)} className={ROW}>
              {"itemId" in entry.target ? (
                <FileText size={15} strokeWidth={1.7} className="shrink-0 text-muted" />
              ) : (
                <LayoutDashboard size={15} strokeWidth={1.7} className="shrink-0 text-muted" />
              )}
              <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              <span className="max-w-[35%] truncate text-[calc(11.5px*var(--text))] text-muted">{entry.place}</span>
            </button>
          </li>
        ))}
        {!found.length && <li className="px-2.5 py-2 text-muted">Nothing found</li>}
      </ul>
    </Dialog>
  );
}

/** Dates for the tasks of a list. */
export function DatesDialog() {
  const id = useStore((s) => s.datingId)!;
  const el = useStore((s) => s.elements[id]);
  const now = useStore((s) => s.today);
  const close = () => useStore.setState({ datingId: null });
  if (el?.type !== "todo") return null;
  const tomorrow = new Date(`${now}T12:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const quick: [string, string][] = [
    ["Today", now],
    ["Tomorrow", dayOf(tomorrow)],
  ];
  return (
    <Dialog label="Dates" onClose={close} className="m-auto w-[480px] p-5">
      <h2 className={HEADING}>Dates</h2>
      <ul className="mt-3 flex max-h-[min(420px,60dvh)] flex-col gap-1 overflow-y-auto">
        {el.items.map((item, i) => (
          <li key={i} className="flex min-h-10 flex-wrap items-center gap-x-2">
            <span className={`min-w-[120px] flex-1 truncate ${item.done ? "line-through opacity-50" : ""}`}>{item.text}</span>
            {quick.map(([name, day]) => (
              <button
                key={name}
                type="button"
                aria-label={`${item.text}: ${name}`}
                aria-pressed={item.due === day}
                onClick={() => setDue(id, i, item.due === day ? "" : day)}
                className="h-7 rounded-[8px] px-2 text-muted transition-colors hover:bg-hover hover:text-ink aria-pressed:bg-tint/[0.13] aria-pressed:text-ink"
              >
                {name}
              </button>
            ))}
            <input
              type="date"
              aria-label={`Date for ${item.text}`}
              value={item.due ?? ""}
              onChange={(event) => setDue(id, i, event.target.value)}
              className={`${FIELD} !h-8 !w-[136px] !px-2 [color-scheme:light_dark]`}
            />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end">
        <button type="button" onClick={close} className={MAIN}>
          Done
        </button>
      </div>
    </Dialog>
  );
}

const FIRST_LABELS: Label[] = [
  { text: "Idea", color: "sand" },
  { text: "Urgent", color: "rose" },
];

/** All labels in use, each once. */
export function labelsOf(els: CanvasElement[]): Label[] {
  const all = new Map<string, Label>();
  for (const el of els) for (const label of el.labels ?? []) if (!all.has(label.text)) all.set(label.text, label);
  return [...all.values()].sort((a, b) => a.text.localeCompare(b.text));
}

export const LabelPill = ({ label }: { label: Label }) => (
  <span
    className="inline-block max-w-[180px] truncate rounded-full px-2.5 py-[3px] text-[calc(11.5px*var(--text))] font-semibold"
    style={{ background: PAPER[label.color].fill, color: PAPER[label.color].ink }}
  >
    {label.text}
  </span>
);

/** Labels for the selected items. */
export function LabelsDialog({ onClose }: { onClose: () => void }) {
  const els = useStore(useShallow((s) => s.selection.flatMap((id) => s.elements[id] ?? []))).filter((el) => !el.locked);
  const [known, setKnown] = useState<Label[]>([]);
  const [text, setText] = useState("");
  const [color, setColor] = useState<NoteColor>("sky");

  useEffect(() => {
    allTexts().then(
      (all) => setKnown((now) => [...new Map([...FIRST_LABELS, ...labelsOf(all), ...now].map((l) => [l.text, l])).values()]),
      () => setKnown(FIRST_LABELS),
    );
  }, []);

  const has = (label: Label) => els.length > 0 && els.every((el) => el.labels?.some((l) => l.text === label.text));

  function add() {
    const name = text.trim();
    if (!name) return;
    const label = known.find((l) => l.text.toLowerCase() === name.toLowerCase()) ?? { text: name, color };
    if (!known.includes(label)) setKnown([...known, label]);
    if (!has(label)) toggleLabel(label);
    setText("");
  }

  return (
    <Dialog label="Labels" onClose={onClose} className="m-auto w-[380px] p-5">
      <h2 className={HEADING}>Labels</h2>
      <div className="mt-3 flex max-h-[200px] flex-wrap gap-2.5 overflow-y-auto p-1">
        {known.map((label) => (
          <button
            key={label.text}
            type="button"
            aria-label={label.text}
            aria-pressed={has(label)}
            onClick={() => toggleLabel(label)}
            className={`flex rounded-full transition-opacity ${has(label) ? "outline-2 outline-offset-2 outline-ink" : "opacity-55 hover:opacity-100"}`}
          >
            <LabelPill label={label} />
          </button>
        ))}
      </div>
      <form
        className="mt-4"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <div className="flex gap-2">
          <input
            autoFocus
            aria-label="New label"
            placeholder="New label"
            value={text}
            maxLength={30}
            onChange={(event) => setText(event.target.value)}
            className={FIELD}
          />
          <button type="submit" disabled={!text.trim()} className={MAIN}>
            <Plus size={15} strokeWidth={2} aria-hidden />
            <span className="sr-only">Add label</span>
          </button>
        </div>
        <div role="radiogroup" aria-label="Label colour" className="mt-2 flex">
          {NOTE_COLORS.map((name) => (
            <button
              key={name}
              type="button"
              role="radio"
              aria-label={PAPER[name].label}
              aria-checked={name === color}
              onClick={() => setColor(name)}
              className="group grid size-8 place-items-center"
            >
              <Swatch fill={PAPER[name].fill} active={name === color} />
            </button>
          ))}
        </div>
      </form>
    </Dialog>
  );
}
