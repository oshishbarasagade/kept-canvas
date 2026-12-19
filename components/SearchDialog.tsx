import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { type CanvasElement, textOf } from "@/lib/types";
import { allTexts, goToElement } from "@/lib/workspace";
import { Dialog } from "./Dialog";

const MAX_RESULTS = 50;
const plain = (el: CanvasElement) => textOf(el).replace(/\s+/g, " ").trim();

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const [texts, setTexts] = useState<CanvasElement[] | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const canvases = useStore((s) => s.canvases);

  useEffect(() => {
    allTexts().then(setTexts, () => setTexts([]));
  }, []);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const needle = query.trim().toLowerCase();
  const results = needle
    ? (texts ?? []).filter((el) => plain(el).toLowerCase().includes(needle)).slice(0, MAX_RESULTS)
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
      {needle && texts && (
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
              <Snippet text={plain(el)} needle={needle} />
              <span className="max-w-[35%] shrink-0 truncate text-[calc(11.5px*var(--text))] text-muted">
                {canvases.find((c) => c.id === el.canvasId)?.name}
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
  const at = Math.max(text.toLowerCase().indexOf(needle), 0);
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
