import {
  Clock3, Flag, Hash, Lightbulb, type LucideIcon, PawPrint, Plane, Plus, Search, Smile, Sticker, Trophy, Utensils, X,
} from "lucide-react";
import { type KeyboardEvent, memo, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  addEmoji, addPack, type Emoji, type EmojiGroup, loadEmojis, PACKS, remembered, rememberTone, searchEmojis, TONE_NAMES, TONES,
  withoutTone, withTone,
} from "@/lib/emoji";
import { setTool } from "@/lib/store";
import type { Point } from "@/lib/types";
import { isOverPanel } from "@/lib/unsorted";
import { EmojiGlyph } from "./EmojiGlyph";
import { useOnScreen } from "./useOnScreen";

const LONG_PRESS = 380;
const DRAG_THRESHOLD = 5;
const GHOST = 84;
const ICONS: LucideIcon[] = [Smile, PawPrint, Utensils, Trophy, Plane, Lightbulb, Hash, Flag];
const HEADING = "sticky top-0 z-10 flex h-8 items-center bg-surface px-1 text-[calc(11.5px*var(--text))] font-medium text-muted";
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(38px,1fr))]";

type Shown = { emoji: string; name: string };
type Press = { start: Point; item: Shown; dragging: boolean; long: boolean; timer: number; events: AbortController };

/** All emojis, as on the keyboard of a phone. A click puts one on the canvas, or it is dragged there. */
export function EmojiPanel() {
  const [groups, setGroups] = useState<EmojiGroup[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  // The recent ones stay in place while the panel is open, or they would move under the pointer.
  const [memory, setMemory] = useState(remembered);
  const [ghost, setGhost] = useState<{ at: Point; emoji: string } | null>(null);
  const [toning, setToning] = useState<{ item: Emoji; box: DOMRect } | null>(null);
  const [active, setActive] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  /** The click that follows a drag or a long press means nothing. */
  const ignoreClick = useRef(false);
  useOnScreen(root);

  useEffect(
    () => () => {
      clearTimeout(press.current?.timer);
      press.current?.events.abort();
    },
    [],
  );
  useEffect(() => {
    let current = true;
    loadEmojis().then(
      (loaded) => current && setGroups(loaded),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, []);

  const all = useMemo(() => groups?.flatMap((g) => g.emojis) ?? [], [groups]);
  const byEmoji = useMemo(() => new Map(all.map((item) => [item.emoji, item])), [all]);
  const found = useMemo(() => (query.trim() ? searchEmojis(all, query) : null), [all, query]);
  const packs = useMemo(
    () => PACKS.map(({ name, emojis }) => ({ name, items: emojis.flatMap((emoji) => byEmoji.get(emoji) ?? []) })),
    [byEmoji],
  );

  const show = (item: Emoji): Shown => ({ emoji: withTone(item, memory.tones[item.emoji] ?? 0), name: item.name });
  const sourceOf = (emoji: string) =>
    byEmoji.get(emoji) ?? all.find((item) => item.tones && withoutTone(emoji) === item.emoji.replace(/\ufe0f$/, ""));

  function openTones(button: Element) {
    const item = sourceOf((button as HTMLElement).dataset.emoji!);
    if (item?.tones) setToning({ item, box: button.getBoundingClientRect() });
    return !!item?.tones;
  }

  function chooseTone(item: Emoji, tone: number) {
    rememberTone(item, tone);
    setMemory((m) => ({ ...m, tones: { ...m.tones, [item.emoji]: tone } }));
    setToning(null);
    addEmoji(withTone(item, tone), item.name);
  }

  const buttonAt = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>("[data-emoji]");

  function onPointerDown(event: PointerEvent) {
    ignoreClick.current = false;
    const button = buttonAt(event.target);
    setToning(null);
    if (!button || event.button !== 0) return;
    const item = { emoji: button.dataset.emoji!, name: button.dataset.name! };
    const timer = window.setTimeout(() => {
      if (!press.current || press.current.dragging) return;
      press.current.long = openTones(button);
      ignoreClick.current = press.current.long;
    }, LONG_PRESS);
    // Heard everywhere, because a quick movement leaves the panel at once.
    const events = new AbortController();
    const { signal } = events;
    window.addEventListener("pointermove", onPointerMove, { signal });
    window.addEventListener("pointerup", onPointerUp, { signal });
    window.addEventListener("pointercancel", onPointerUp, { signal });
    press.current = { start: { x: event.clientX, y: event.clientY }, item, dragging: false, long: false, timer, events };
  }

  function onPointerMove(event: globalThis.PointerEvent) {
    const p = press.current;
    if (!p || p.long) return;
    const at = { x: event.clientX, y: event.clientY };
    if (!p.dragging && Math.hypot(at.x - p.start.x, at.y - p.start.y) > DRAG_THRESHOLD) {
      p.dragging = ignoreClick.current = true;
      clearTimeout(p.timer);
    }
    if (p.dragging) setGhost({ at, emoji: p.item.emoji });
  }

  function onPointerUp(event: globalThis.PointerEvent) {
    const p = press.current;
    press.current = null;
    if (!p) return;
    clearTimeout(p.timer);
    p.events.abort();
    setGhost(null);
    if (event.type !== "pointerup") return;
    const at = { x: event.clientX, y: event.clientY };
    const under = document.elementFromPoint(at.x, at.y);
    if (p.long) {
      // Like on a phone: slide to a tone and let go.
      const tone = under?.closest<HTMLElement>("[data-tone]")?.dataset.tone;
      const item = sourceOf(p.item.emoji);
      if (tone && item) chooseTone(item, Number(tone));
    } else if (p.dragging && !root.current!.contains(under) && under?.closest('[data-testid="canvas"]') && !isOverPanel(at)) {
      addEmoji(p.item.emoji, p.item.name, at);
    }
  }

  function onSearchKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (query) setQuery("");
      else setTool("select");
    } else if (event.key === "Enter" && found?.[0]) {
      event.preventDefault();
      const { emoji, name } = show(found[0]);
      addEmoji(emoji, name);
    }
  }

  const sections = [
    ...(memory.recent.length ? [{ name: "Recently used", icon: Clock3 }] : []),
    { name: "Sticker packs", icon: Sticker },
    ...(groups ?? []).map(({ name }, i) => ({ name, icon: ICONS[i] ?? Smile })),
  ];
  const sectionOf = (name: string) => list.current?.querySelector<HTMLElement>(`[data-section="${name}"]`);

  function onScroll() {
    setToning(null);
    const top = list.current!.scrollTop + 40;
    const current = sections.findLast(({ name }) => (sectionOf(name)?.offsetTop ?? Infinity) <= top);
    setActive(current?.name ?? "");
  }

  return (
    <div
      ref={root}
      role="dialog"
      aria-label="Emojis"
      onContextMenu={(event) => {
        const button = buttonAt(event.target);
        if (!(event.target as HTMLElement).closest("input")) event.preventDefault();
        if (button && !toning && openTones(button)) ignoreClick.current = true;
      }}
      className="absolute top-1/2 left-full ml-3 flex h-[min(460px,calc(100dvh-var(--bar)-88px))] w-[min(344px,calc(100vw-88px))] -translate-y-1/2 animate-fade flex-col overflow-hidden rounded-[16px] bg-surface shadow-panel"
    >
      <div className="flex items-center gap-1 p-2.5 pb-1.5">
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[10px] bg-well pr-1 pl-2.5 ring-1 ring-tint/[0.07] ring-inset focus-within:ring-tint/25">
          <Search size={14} strokeWidth={1.8} className="shrink-0 text-muted" />
          <input
            autoFocus={matchMedia("(pointer: fine)").matches}
            aria-label="Search emojis"
            placeholder="Search"
            value={query}
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value);
              list.current?.scrollTo(0, 0);
            }}
            onKeyDown={onSearchKey}
            className="min-w-0 flex-1 bg-transparent outline-none select-text placeholder:text-faint"
          />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="icon-button !size-7">
              <X size={13} strokeWidth={1.8} />
            </button>
          )}
        </label>
        <button type="button" aria-label="Close emojis" onClick={() => setTool("select")} className="icon-button !size-9">
          <X size={16} strokeWidth={1.7} />
        </button>
      </div>

      <div
        ref={list}
        data-testid="emoji-list"
        className="relative min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-2.5 pb-2 [-webkit-touch-callout:none]"
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onClick={(event) => {
          const button = buttonAt(event.target);
          if (button && !ignoreClick.current) addEmoji(button.dataset.emoji!, button.dataset.name!);
          ignoreClick.current = false;
        }}
      >
        {failed && <p className="px-1 py-8 text-center text-muted">The emojis couldn’t be loaded. Check the connection and open them again.</p>}
        {found ? (
          found.length ? (
            <div className={`${GRID} pt-1`}>{found.map((item) => <Button key={item.emoji} {...show(item)} tones={!!item.tones} />)}</div>
          ) : (
            groups && <p className="px-1 py-8 text-center text-muted">No emoji for “{query.trim()}”.</p>
          )
        ) : (
          <>
            {memory.recent.length > 0 && (
              <section data-section="Recently used" aria-label="Recently used">
                <h3 className={HEADING}>Recently used</h3>
                <div className={GRID}>
                  {memory.recent.map((item) => (
                    <Button key={item.emoji} {...item} />
                  ))}
                </div>
              </section>
            )}
            {groups && (
              <section data-section="Sticker packs" aria-label="Sticker packs">
                {packs.map(({ name, items }) => (
                  <div key={name}>
                    <h3 className={HEADING}>
                      <span className="flex-1">{name} stickers</span>
                      <button
                        type="button"
                        aria-label={`Add all ${name} stickers`}
                        onClick={() => addPack(items.map(show))}
                        className="flex h-6 items-center gap-1 rounded-[7px] px-1.5 transition-colors hover:bg-hover hover:text-ink"
                      >
                        <Plus size={12} strokeWidth={2} />
                        Add all
                      </button>
                    </h3>
                    <div className={GRID}>
                      {items.map((item) => (
                        <Button key={item.emoji} {...show(item)} tones={!!item.tones} />
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            )}
            {groups?.map((group) => <Group key={group.name} group={group} tones={memory.tones} />)}
          </>
        )}
      </div>

      {!found && (
        <div role="group" aria-label="Categories" className="flex shrink-0 justify-between border-t border-line px-2 py-1.5">
          {sections.map(({ name, icon: Icon }, i) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              title={name}
              aria-pressed={active ? active === name : i === 0}
              onClick={() => {
                const section = sectionOf(name);
                if (section) list.current!.scrollTo({ top: section.offsetTop });
              }}
              className="grid h-8 min-w-0 flex-1 place-items-center rounded-[8px] text-muted transition-colors hover:text-ink aria-pressed:bg-tint/[0.1] aria-pressed:text-ink"
            >
              <Icon size={16} strokeWidth={1.7} />
            </button>
          ))}
        </div>
      )}

      {toning && <Tones {...toning} onChoose={(tone) => chooseTone(toning.item, tone)} onClose={() => setToning(null)} />}
      {ghost &&
        createPortal(
          <div
            className="pointer-events-none fixed top-0 left-0 z-50 opacity-90 drop-shadow-lg"
            style={{ transform: `translate(${ghost.at.x - GHOST / 2}px, ${ghost.at.y - GHOST / 2}px)` }}
          >
            <EmojiGlyph emoji={ghost.emoji} size={GHOST} />
          </div>,
          document.body,
        )}
    </div>
  );
}

const Group = memo(function Group({ group: { name, emojis }, tones }: { group: EmojiGroup; tones: Record<string, number> }) {
  return (
    <section data-section={name} aria-label={name}>
      <h3 className={HEADING}>{name}</h3>
      <div className={GRID}>
        {emojis.map((item) => (
          <Button key={item.emoji} emoji={withTone(item, tones[item.emoji] ?? 0)} name={item.name} tones={!!item.tones} />
        ))}
      </div>
    </section>
  );
});

const Button = memo(function Button({ emoji, name, tones }: Shown & { tones?: boolean }) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-haspopup={tones || undefined}
      title={name}
      data-emoji={emoji}
      data-name={name}
      className="grid h-[38px] place-items-center rounded-[9px] transition-[background-color,scale] duration-100 hover:bg-hover active:scale-90"
    >
      <EmojiGlyph emoji={emoji} size={27} />
    </button>
  );
});

type TonesProps = { item: Emoji; box: DOMRect; onChoose: (tone: number) => void; onClose: () => void };

function Tones({ item, box, onChoose, onClose }: TonesProps) {
  const ref = useRef<HTMLDivElement>(null);
  const width = TONES.length * 42 + 12;
  const left = Math.min(Math.max(8, box.left + box.width / 2 - width / 2), innerWidth - width - 8);

  useEffect(() => {
    ref.current!.querySelector("button")!.focus({ preventScroll: true });
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [onClose]);

  function onKeyDown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === "Escape") return onClose();
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const buttons = [...ref.current!.querySelectorAll("button")];
    buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement) + step + buttons.length) % buttons.length]!.focus();
  }

  return createPortal(
    <div
      ref={ref}
      role="group"
      aria-label={`Skin tones for ${item.name}`}
      onKeyDown={onKeyDown}
      // Events of a portal also reach the panel, which must not take them for its own.
      onPointerDown={(event) => event.stopPropagation()}
      style={{ left, top: box.top > 62 ? box.top - 54 : box.bottom + 6, width }}
      className="fixed z-50 flex animate-enter rounded-[13px] bg-raised p-1.5 shadow-panel"
    >
      {TONES.map((_, tone) => (
        <button
          key={tone}
          type="button"
          data-tone={tone}
          aria-label={TONE_NAMES[tone]}
          onClick={() => onChoose(tone)}
          className="grid size-[42px] place-items-center rounded-[9px] transition-colors hover:bg-hover"
        >
          <EmojiGlyph emoji={withTone(item, tone)} size={30} />
        </button>
      ))}
    </div>,
    document.body,
  );
}
