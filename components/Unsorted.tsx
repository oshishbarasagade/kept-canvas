import { AudioLines, Globe, Inbox, Paperclip, Play, SquareArrowOutUpLeft, Trash2, X } from "lucide-react";
import { type PointerEvent, useRef, useState } from "react";
import { formatMoney, monthOf, monthTotals } from "@/lib/money";
import { countdownWords, formatTime } from "@/lib/paint";
import { ofHours, totalsOn } from "@/lib/plan";
import { wordsOf } from "@/lib/rich";
import { nameOfCanvas, useStore } from "@/lib/store";
import { cardOf, paperOf } from "@/lib/style";
import type { CanvasElement, Point } from "@/lib/types";
import { addUnsortedText, deleteUnsorted, isOverPanel, placeUnsorted } from "@/lib/unsorted";
import { hostOf } from "@/lib/url";
import { EmojiGlyph } from "./EmojiGlyph";
import { useAssetUrl } from "./LiveMedia";
import { pickUnsorted } from "./pickMedia";
import { KINDS } from "./TrashDialog";
import { useLook } from "./useLook";

const PLACE = "fixed top-[calc(var(--bar)+env(safe-area-inset-top)+12px)] right-[max(14px,env(safe-area-inset-right))] z-20";
const DRAG_THRESHOLD = 5;

/** A place for things that don't have one on a canvas yet. The same on all canvases. */
export function Unsorted() {
  const open = useStore((s) => s.unsortedOpen);
  const count = useStore((s) => Object.keys(s.unsorted).length);
  if (open) return <Panel />;
  return (
    <button
      type="button"
      aria-label={count ? `Unsorted, ${count}` : "Unsorted"}
      aria-expanded={false}
      onClick={() => useStore.setState({ unsortedOpen: true })}
      className={`${PLACE} flex h-9 items-center gap-2 rounded-[11px] bg-surface px-3 text-muted shadow-float transition-colors hover:text-ink`}
    >
      <Inbox size={15} strokeWidth={1.7} />
      <span className="max-[480px]:sr-only">Unsorted</span>
      {count > 0 && <Count n={count} />}
    </button>
  );
}

const Count = ({ n }: { n: number }) => (
  <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-tint/10 px-1.5 text-[calc(11px*var(--text))] font-medium text-ink tabular-nums">
    {n}
  </span>
);

function Panel() {
  const items = useStore((s) => s.unsorted);
  const over = useStore((s) => s.overUnsorted);
  const [drag, setDrag] = useState<{ id: string; at: Point; grip: Point } | null>(null);
  const list = Object.values(items).sort((a, b) => b.z - a.z);
  const dragged = drag && items[drag.id];
  return (
    <>
      <section
        aria-label="Unsorted"
        data-unsorted
        className={`${PLACE} flex max-h-[calc(100dvh-var(--bar)-88px)] w-[min(264px,calc(100vw-104px))] animate-fade flex-col rounded-[16px] bg-surface shadow-float ${
          over ? "outline-[1.5px] outline-mark" : ""
        }`}
      >
        <header className="flex h-11 shrink-0 items-center gap-2 pr-1.5 pl-3.5">
          <h2 className="font-semibold">Unsorted</h2>
          {list.length > 0 && <Count n={list.length} />}
          <button
            type="button"
            aria-label="Close Unsorted"
            onClick={() => useStore.setState({ unsortedOpen: false })}
            className="icon-button ml-auto"
          >
            <X size={15} strokeWidth={1.7} />
          </button>
        </header>
        <Entry />
        {list.length ? (
          <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain p-2.5 pt-0">
            {list.map((el) => (
              <Item
                key={el.id}
                el={el}
                hidden={drag?.id === el.id}
                onDrag={(at, grip) => setDrag(at && { id: el.id, at, grip })}
              />
            ))}
          </ul>
        ) : (
          <p className="px-6 pt-3 pb-7 text-center leading-5 text-muted">
            Collect links, notes and files here. Drag them onto any canvas later.
          </p>
        )}
      </section>
      {drag && dragged && (
        <div
          className="pointer-events-none fixed top-0 left-0 z-50 w-[220px] overflow-hidden rounded-[12px] opacity-90 shadow-panel"
          style={{ transform: `translate(${drag.at.x - drag.grip.x}px, ${drag.at.y - drag.grip.y}px)` }}
        >
          <Card el={dragged} />
        </div>
      )}
    </>
  );
}

function Entry() {
  const [text, setText] = useState("");
  const add = () => {
    if (!text.trim()) return;
    addUnsortedText(text);
    setText("");
  };
  return (
    <form
      className="mx-2.5 mb-2.5 flex shrink-0 items-start rounded-[11px] bg-well ring-1 ring-tint/[0.07] ring-inset focus-within:ring-tint/25"
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <textarea
        aria-label="Write a note or paste a link"
        placeholder="Write a note or paste a link"
        rows={1}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          add();
        }}
        className="field-sizing-content max-h-32 min-h-9 min-w-0 flex-1 resize-none bg-transparent py-[9px] pl-3 leading-[18px] outline-none select-text placeholder:text-faint"
      />
      <button type="button" aria-label="Add files" onClick={() => void pickUnsorted()} className="icon-button m-0.5">
        <Paperclip size={15} strokeWidth={1.7} />
      </button>
    </form>
  );
}

type ItemProps = {
  el: CanvasElement;
  hidden: boolean;
  /** `at` is null when the drag is over. `grip` is where the card is held. */
  onDrag: (at: Point | null, grip: Point) => void;
};

function Item({ el, hidden, onDrag }: ItemProps) {
  const press = useRef<{ start: Point; grip: Point; dragging: boolean } | null>(null);
  const name = (el.type === "board" && nameOfCanvas(el.target)) || wordsOf(el).trim().split("\n")[0] || KINDS[el.type][0];

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY };
    press.current = { start, grip: { x: start.x - box.left, y: start.y - box.top }, dragging: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent) {
    const p = press.current;
    if (!p) return;
    const at = { x: event.clientX, y: event.clientY };
    p.dragging ||= Math.hypot(at.x - p.start.x, at.y - p.start.y) > DRAG_THRESHOLD;
    if (p.dragging) onDrag(at, p.grip);
  }

  function finish(event: PointerEvent) {
    const p = press.current;
    press.current = null;
    if (!p?.dragging) return;
    onDrag(null, p.grip);
    const at = { x: event.clientX, y: event.clientY };
    const outside = document.elementFromPoint(at.x, at.y)?.closest('[data-testid="canvas"]');
    if (event.type === "pointerup" && outside && !isOverPanel(at)) placeUnsorted(el.id, at);
  }

  const action =
    "grid size-7 place-items-center rounded-[8px] bg-raised text-ink shadow-float transition-colors hover:bg-tip";
  return (
    <li
      id={`unsorted-${el.id}`}
      tabIndex={-1}
      className={`group relative shrink-0 rounded-[12px] ${hidden ? "opacity-30" : ""}`}
    >
      <div
        data-testid="unsorted-item"
        // Up and down scrolls the list. Pulling to the side takes the card out.
        className="cursor-grab touch-pan-y overflow-hidden rounded-[12px]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <Card el={el} />
      </div>
      <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
        <button type="button" aria-label={`Place ${name} on the canvas`} onClick={() => placeUnsorted(el.id)} className={action}>
          <SquareArrowOutUpLeft size={14} strokeWidth={1.8} />
        </button>
        <button type="button" aria-label={`Delete ${name}`} onClick={() => deleteUnsorted(el.id)} className={action}>
          <Trash2 size={14} strokeWidth={1.8} />
        </button>
      </div>
    </li>
  );
}

/** A small view of an item, in its own colours. */
function Card({ el }: { el: CanvasElement }) {
  const look = useLook();
  if (el.type === "image" || el.type === "video") {
    return (
      <div className="relative">
        <Picture assetId={el.assetId} video={el.type === "video"} ratio={el.width / el.height} />
        {el.type === "video" && (
          <span className="absolute inset-0 m-auto grid size-9 place-items-center rounded-full bg-black/60 text-white">
            <Play size={15} fill="currentColor" strokeWidth={0} />
          </span>
        )}
      </div>
    );
  }
  if (el.type === "link") {
    const { fill, ink, muted, title } = cardOf(el, look);
    return (
      <div style={{ background: fill, color: ink }}>
        {el.assetId && !el.hidePicture && <Picture assetId={el.assetId} ratio={Math.min(2.4, Math.max(1.2, el.preview?.ratio ?? 1.9))} />}
        <div className="p-3">
          <p className="flex items-center gap-2 text-[calc(11.5px*var(--text))]" style={{ color: muted }}>
            {el.preview?.icon ? <img src={el.preview.icon} alt="" className="size-3.5" /> : <Globe size={14} strokeWidth={1.5} />}
            <span className="truncate">{hostOf(el.url)}</span>
          </p>
          <p className="mt-1 line-clamp-2 leading-[18px] font-semibold break-words" style={{ color: title }}>
            {el.title || el.preview?.title || hostOf(el.url)}
          </p>
        </div>
      </div>
    );
  }
  if (el.type === "audio") {
    const { fill, ink, muted } = cardOf(el, look);
    return (
      <div className="flex items-center gap-2.5 p-3" style={{ background: fill, color: ink }}>
        <AudioLines size={16} strokeWidth={1.7} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{el.name}</span>
        <span className="tabular-nums" style={{ color: muted }}>
          {el.duration > 0 && formatTime(el.duration)}
        </span>
      </div>
    );
  }
  if (el.type === "emoji") {
    return (
      <div className="grid place-items-center bg-well p-3">
        <EmojiGlyph emoji={el.emoji} size={56} />
      </div>
    );
  }
  if (el.type === "countdown") {
    const { fill, ink, title } = cardOf(el, look);
    return (
      <div className="p-3" style={{ background: fill, color: ink }}>
        <p className="truncate font-semibold">{el.title || "Countdown"}</p>
        <p className="font-semibold" style={{ color: title }}>
          {countdownWords(el, look.today).join(" ")}
        </p>
      </div>
    );
  }
  if (el.type === "money") {
    const { fill, ink, muted } = cardOf(el, look);
    return (
      <div className="p-3" style={{ background: fill, color: ink }}>
        <p className="truncate font-semibold">{el.title || "Money"}</p>
        <p className="truncate" style={{ color: muted }}>
          {formatMoney(monthTotals(el, monthOf(look.today)).left, el.currency)} left this month
        </p>
      </div>
    );
  }
  if (el.type === "plan") {
    const { fill, ink, muted } = cardOf(el, look);
    const { done, plan } = totalsOn(el, look.today);
    return (
      <div className="p-3" style={{ background: fill, color: ink }}>
        <p className="truncate font-semibold">{el.title || "Habits"}</p>
        <p className="truncate" style={{ color: muted }}>
          {ofHours(done, plan).join(" ")} today
        </p>
      </div>
    );
  }
  if (el.type === "board") {
    const { fill, title } = cardOf(el, look);
    const [, Icon] = KINDS.board;
    return (
      <div className="flex items-center gap-2.5 p-3 font-semibold" style={{ background: fill, color: title }}>
        <Icon size={16} strokeWidth={1.7} className="shrink-0" />
        <span className="truncate">{nameOfCanvas(el.target) ?? "Deleted canvas"}</span>
      </div>
    );
  }
  // Text has no paper of its own, so here it gets the plain one.
  const { fill, ink } = paperOf(el.type === "note" || el.type === "todo" || el.type === "table" ? el : {}, look);
  return (
    <div className="p-3 leading-[19px]" style={{ background: fill, color: ink }}>
      {el.type === "table" ? (
        <table className="w-full table-fixed">
          <tbody>
            {el.cells.slice(0, 5).map((row, i) => (
              <tr key={i} className={i ? "" : "font-semibold"}>
                {row.map((cell, k) => (
                  <td key={k} className="truncate pr-2">
                    {cell || " "}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : el.type === "todo" ? (
        <ul>
          {el.items.slice(0, 5).map((item, i) => (
            <li key={i} className={`truncate ${item.done ? "line-through opacity-50" : ""}`}>
              {item.done ? "☑" : "☐"} {item.text}
            </li>
          ))}
          {el.items.length > 5 && <li className="opacity-60">+{el.items.length - 5} more</li>}
        </ul>
      ) : (
        <p className="line-clamp-6 break-words whitespace-pre-wrap">{wordsOf(el) || "Empty note"}</p>
      )}
    </div>
  );
}

function Picture({ assetId, video, ratio }: { assetId: string; video?: boolean; ratio: number }) {
  const { url, missing } = useAssetUrl(assetId);
  return (
    <div className="grid max-h-[220px] w-full place-items-center bg-well text-muted" style={{ aspectRatio: ratio }}>
      {missing && "Unavailable"}
      {url && video && <video src={url} muted playsInline preload="metadata" className="pointer-events-none size-full object-cover" />}
      {url && !video && <img src={url} alt="" draggable={false} className="size-full object-cover" />}
    </div>
  );
}
