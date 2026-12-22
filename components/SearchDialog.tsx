import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { nameOfCanvas } from "@/lib/store";
import { wordsOf } from "@/lib/rich";
import type { CanvasElement } from "@/lib/types";
import { allTexts, goToElement } from "@/lib/workspace";
import { Dialog } from "./Dialog";
import { LabelPill, labelsOf } from "./ItemDialogs";
import { KINDS } from "./TrashDialog";

const MAX_RESULTS = 50;
const plain = (el: CanvasElement) => wordsOf(el).replace(/\s+/g, " ").trim();
const searched = (el: CanvasElement) => [plain(el), ...(el.labels ?? []).map((l) => l.text)].join(" ").toLowerCase();

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const [texts, setTexts] = useState<CanvasElement[] | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [label, setLabel] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    allTexts().then(setTexts, () => setTexts([]));
  }, []);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const needle = query.trim().toLowerCase();
  const labels = labelsOf(texts ?? []);
  const results =
    needle || label
      ? (texts ?? [])
          .filter((el) => searched(el).includes(needle) && (!label || el.labels?.some((l) => l.text === label)))
          .slice(0, MAX_RESULTS)
      : [];

  function open(el: CanvasElement | undefined) {
    if (!el) return;
    onClose();
    void goToElement(el);
  }

  return (
    <Dialog label="Search notes" onClose={onClose} className="mx-auto mt-[14vh] mb-auto w-[460px] overflow-hidden">
      <div className="flex h-12 items-center gap-3 px-4">
        <Search size={16} strokeWidth={1.7} className="shrink-0 text-muted" />
        <input
          autoFocus
          role="combobox"
          aria-label="Search notes"
          aria-expanded={results.length > 0}
          aria-controls="search-results"
          aria-activedescendant={results[active] && `result-${results[active].id}`}
          placeholder="Search notes on all canvases"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
            if (step && results.length) {
              event.preventDefault();
              setActive((active + step + results.length) % results.length);
            } else if (event.key === "Enter") {
              event.preventDefault();
              open(results[active]);
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-[calc(14px*var(--text))] outline-none select-text placeholder:text-faint"
        />
      </div>
      {labels.length > 0 && (
        <div role="group" aria-label="Labels" className="flex max-h-[84px] flex-wrap gap-1.5 overflow-y-auto px-4 pt-1 pb-3">
          {labels.map((l) => (
            <button
              key={l.text}
              type="button"
              aria-label={l.text}
              aria-pressed={l.text === label}
              // Typing goes on in the field.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setLabel(l.text === label ? null : l.text);
                setActive(0);
              }}
              className={`flex rounded-full transition-opacity ${l.text === label ? "outline-2 outline-offset-1 outline-ink" : "opacity-65 hover:opacity-100"}`}
            >
              <LabelPill label={l} />
            </button>
          ))}
        </div>
      )}
      {(needle || label) && texts && (
        <div
          ref={list}
          id="search-results"
          role="listbox"
          aria-label="Results"
          className="max-h-[min(360px,50vh)] overflow-y-auto border-t border-line p-1.5"
        >
          {results.map((el, i) => (
            <button
              key={el.id}
              id={`result-${el.id}`}
              type="button"
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              onMouseMove={() => setActive(i)}
              onClick={() => open(el)}
              className={`flex w-full items-center gap-4 rounded-[10px] px-3 py-2 text-left ${
                i === active ? "bg-hover" : ""
              }`}
            >
              <Snippet text={plain(el) || KINDS[el.type][0]} needle={needle} />
              {el.labels?.slice(0, 2).map((l) => <LabelPill key={l.text} label={l} />)}
              <span className="max-w-[35%] shrink-0 truncate text-[calc(11.5px*var(--text))] text-muted">
                {nameOfCanvas(el.canvasId)}
              </span>
            </button>
          ))}
          {!results.length && <p className="px-3 py-2.5 text-muted">No notes found</p>}
        </div>
      )}
    </Dialog>
  );
}

/** The part of the text around the match. */
function Snippet({ text, needle }: { text: string; needle: string }) {
  const at = text.toLowerCase().indexOf(needle);
  // Found by its label.
  if (at < 0) return <span className="min-w-0 flex-1 truncate text-ink/75">{text.slice(0, 160)}</span>;
  const start = at > 24 ? text.lastIndexOf(" ", at - 12) + 1 : 0;
  return (
    <span className="min-w-0 flex-1 truncate text-ink/75">
      {start > 0 && "…"}
      {text.slice(start, at)}
      <mark className="bg-transparent font-semibold text-ink">{text.slice(at, at + needle.length)}</mark>
      {text.slice(at + needle.length, at + 160)}
    </span>
  );
}
