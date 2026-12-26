import { Bell, BellOff, CalendarDays, Check, ChevronDown } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { describeTime } from "@/lib/dates";
import { Calendar } from "./DatesDialog";
import { TimePicker } from "./TimePicker";

const GAP = 6;
const EDGE = 12;
const FACE =
  "flex h-11 w-full min-w-0 items-center gap-2.5 rounded-[12px] bg-tint/[0.05] px-3.5 text-left ring-1 ring-tint/[0.07] transition-colors outline-none ring-inset hover:bg-tint/[0.08] focus-visible:ring-tint/40 aria-expanded:bg-tint/[0.09] aria-expanded:ring-tint/25";
const QUICK = "h-8 rounded-full bg-tint/[0.06] px-3 whitespace-nowrap transition-colors hover:bg-tint/[0.12] aria-pressed:bg-ink aria-pressed:font-medium aria-pressed:text-on-ink";
const FOOT = "h-9 rounded-[10px] px-3 text-muted transition-colors hover:bg-hover hover:text-ink";

type DropProps = { label: string; face: ReactNode; className?: string; width?: number; children: (close: () => void) => ReactNode };

/** A button with a panel. The panel lies above everything, so windows and their edges never cut it off. */
export function Drop({ label, face, className = FACE, width, children }: DropProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const box = panel.current;
    if (!open || !box) return;
    const place = () => {
      const at = button.current!.getBoundingClientRect();
      if (!width) box.style.minWidth = `${at.width}px`;
      const { offsetWidth: w, offsetHeight: h } = box;
      const below = at.bottom + GAP;
      const top = below + h <= innerHeight - EDGE ? below : Math.max(EDGE, at.top - GAP - h >= EDGE ? at.top - GAP - h : innerHeight - EDGE - h);
      box.style.top = `${top}px`;
      box.style.left = `${Math.max(EDGE, Math.min(at.left, innerWidth - EDGE - w))}px`;
    };
    place();
    const sizes = new ResizeObserver(place);
    sizes.observe(box);
    // It stays with its button, for as long as that can be seen.
    const onScroll = (event: Event) => {
      if (box.contains(event.target as Node)) return;
      const { top, bottom } = button.current!.getBoundingClientRect();
      if (bottom < 0 || top > innerHeight) box.hidePopover();
      else place();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      sizes.disconnect();
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open, width]);

  return (
    <>
      <button ref={button} type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={open} popoverTarget={id} className={className}>
        {face}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="group"
        aria-label={label}
        onBeforeToggle={(event) => setOpen(event.newState === "open")}
        style={{ width }}
        className="fixed inset-auto m-0 max-h-[calc(100dvh-24px)] max-w-[calc(100vw-24px)] overflow-y-auto rounded-[16px] border-0 bg-raised p-0 text-ink shadow-panel open:animate-enter"
      >
        {open && children(() => panel.current?.hidePopover())}
      </div>
    </>
  );
}

const DAYTIMES = ["07:00", "09:00", "14:00", "18:00", "20:00"];

type TimeProps = { label: string; time: string; /** What to show without a time. Left out if there always is one. */ none?: string; className?: string; face?: ReactNode; onChange: (time: string) => void };

export function TimeField({ label, time, none, className, face, onChange }: TimeProps) {
  const Icon = time ? Bell : BellOff;
  return (
    <Drop
      label={label}
      width={300}
      className={className}
      face={
        face ?? (
          <>
            <Icon size={15} strokeWidth={1.8} className="shrink-0 text-muted" />
            <span className={`flex-1 truncate font-medium tabular-nums ${time ? "" : "text-muted"}`}>{time ? describeTime(time) : none}</span>
          </>
        )
      }
    >
      {(close) => <TimeChoice time={time} none={none} onChange={onChange} close={close} />}
    </Drop>
  );
}

function TimeChoice({ time, none, onChange, close }: Pick<TimeProps, "time" | "none" | "onChange"> & { close: () => void }) {
  // Nothing is set before a click, only a sensible time is shown.
  const [shown, setShown] = useState(time || "18:00");
  const set = (next: string) => {
    setShown(next);
    onChange(next);
  };
  return (
    <div className="p-4">
      <TimePicker time={shown} onChange={set} />
      <div className="mt-4 flex flex-wrap gap-1.5">
        {DAYTIMES.map((one) => <button key={one} type="button" aria-pressed={time === one} onClick={() => set(one)} className={QUICK}>{describeTime(one)}</button>)}
      </div>
      <div className="mt-4 flex justify-between border-t border-line pt-3">
        {none ? <button type="button" onClick={() => { onChange(""); close(); }} className={`-ml-2 ${FOOT}`}>{none}</button> : <span />}
        <button type="button" onClick={() => { onChange(shown); close(); }} className="h-9 rounded-[10px] bg-ink px-4 font-medium text-on-ink hover:opacity-90">Done</button>
      </div>
    </div>
  );
}

type DateProps = { label: string; day: string; today: string; none?: string; quick: [name: string, day: string][]; onChange: (day: string) => void };

export function DateField({ label, day, today, none, quick, onChange }: DateProps) {
  const name = day && new Date(`${day}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  return (
    <Drop
      label={label}
      width={316}
      face={
        <>
          <CalendarDays size={15} strokeWidth={1.8} className="shrink-0 text-muted" />
          <span className={`flex-1 truncate font-medium ${day ? "" : "text-muted"}`}>{name || none}</span>
        </>
      }
    >
      {(close) => {
        const choose = (next: string) => {
          onChange(next);
          close();
        };
        return (
          <div className="px-4 pt-4 pb-3">
            <div className="flex flex-wrap gap-1.5">
              {quick.map(([name, one]) => <button key={name} type="button" aria-pressed={one === day} onClick={() => choose(one)} className={QUICK}>{name}</button>)}
              {none && <button type="button" aria-pressed={!day} onClick={() => choose("")} className={QUICK}>{none}</button>}
            </div>
            <Calendar chosen={day || undefined} today={today} marked={NO_DAYS} onChoose={choose} />
          </div>
        );
      }}
    </Drop>
  );
}
const NO_DAYS = new Set<string>();

export type Option = { value: string; name: string; about?: string; icon: ReactNode };
type SelectProps = { label: string; value: string; options: Option[]; /** Shown while nothing is chosen, or there is nothing to choose. */ none: string; onChange: (value: string) => void };

export function SelectField({ label, value, options, none, onChange }: SelectProps) {
  const chosen = options.find((option) => option.value === value);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const way = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!way) return;
    event.preventDefault();
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')];
    all[(all.indexOf(document.activeElement as HTMLElement) + way + all.length) % all.length]?.focus();
  };
  return (
    <Drop
      label={label}
      face={
        <>
          {chosen?.icon}
          <span className={`flex-1 truncate font-medium ${chosen ? "" : "text-muted"}`}>{chosen?.name ?? none}</span>
          <ChevronDown size={15} strokeWidth={1.8} className="shrink-0 text-muted" />
        </>
      }
    >
      {(close) => (
        <div role="listbox" aria-label={label} onKeyDown={onKeyDown} className="flex flex-col gap-0.5 p-1.5">
          {!options.length && <p className="px-2.5 py-2 text-muted">{none}</p>}
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              autoFocus={option === (chosen ?? options[0])}
              aria-selected={option === chosen}
              onClick={() => { onChange(option.value); close(); }}
              className="flex min-h-11 items-center gap-2.5 rounded-[11px] px-2.5 py-1.5 text-left transition-colors outline-none hover:bg-hover focus-visible:bg-hover aria-selected:bg-tint/[0.07]"
            >
              {option.icon}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{option.name}</span>
                {option.about && <span className="block truncate text-[calc(11.5px*var(--text))] text-muted">{option.about}</span>}
              </span>
              {option === chosen && <Check size={15} strokeWidth={2.2} className="shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </Drop>
  );
}

export const Switch = ({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) => (
  <button
    type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
    className="relative h-6 w-10 shrink-0 rounded-full bg-tint/[0.14] transition-colors aria-checked:bg-good"
  >
    <span className={`absolute top-[3px] left-[3px] size-[18px] rounded-full bg-white shadow-sm transition-transform ${on ? "translate-x-4" : ""}`} />
  </button>
);
