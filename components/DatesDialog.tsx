import { Bell, ChevronDown, ChevronLeft, ChevronRight, Clock, type LucideIcon, Repeat, X } from "lucide-react";
import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { setDue } from "@/lib/actions";
import { addDays, dayOf, describeDue, describeTime, fromMinutes, toMinutes } from "@/lib/dates";
import { canNotify } from "@/lib/reminders";
import { useStore } from "@/lib/store";
import type { When } from "@/lib/todo";
import { REMINDERS, REPEATS } from "@/lib/types";
import { Dialog } from "./Dialog";
import { TimePicker } from "./TimePicker";

const TIMES = ["09:00", "12:00", "15:00", "18:00", "21:00"];
const CHIP =
  "h-8 rounded-full px-3 whitespace-nowrap ring-1 ring-tint/[0.1] ring-inset transition-colors hover:bg-hover aria-pressed:bg-ink aria-pressed:font-medium aria-pressed:text-on-ink aria-pressed:ring-0";
const SMALL = "text-[calc(11.5px*var(--text))]";

/** Weeks start on Sunday or Monday (or Saturday), depending on the country. */
function firstWeekday() {
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7;
}

/** Day and time for the tasks of a list. */
export function DatesDialog() {
  const dating = useStore((s) => s.dating)!;
  const el = useStore((s) => s.elements[dating.id]);
  const today = useStore((s) => s.today);
  const clock = useStore((s) => s.clock);
  const [picking, setPicking] = useState(false);
  const [allowed, setAllowed] = useState(canNotify);
  const close = () => useStore.setState({ dating: null });
  if (el?.type !== "todo") return null;
  const index = Math.min(dating.index, el.items.length - 1);
  const item = el.items[index]!;
  const { text, due, time } = item;
  const several = el.items.length > 1;
  const set = (change: When) => setDue(el.id, index, { ...item, ...change });
  const setDay = (day: string) => set({ due: day, monthDay: undefined });
  // A time alone means today.
  const setTime = (at: string | undefined) => set({ due: due ?? today, time: at });
  async function setReminder(value: string) {
    const remind = REMINDERS.find((r) => String(r) === value);
    set({ due: due ?? today, time: time ?? "09:00", remind });
    if (remind !== undefined && allowed === "default") setAllowed(await Notification.requestPermission());
  }
  // The next Saturday and Monday that are not today.
  const next = (weekday: number) => addDays(today, (weekday - new Date(`${today}T12:00`).getDay() + 6) % 7 + 1);
  const quick: [string, string][] = [
    ["Today", today],
    ["Tomorrow", addDays(today, 1)],
    ["Saturday", next(6)],
    ["Monday", next(1)],
  ];

  return (
    <Dialog label="Dates" onClose={close} className="m-auto overflow-hidden">
      <div className="flex max-h-[calc(100dvh-32px)] overflow-y-auto max-[640px]:flex-col">
        {several && (
          <div className="flex w-[232px] shrink-0 flex-col bg-well p-3 max-[640px]:w-full">
            <h2 className="px-2.5 pt-2 pb-2.5 font-semibold">Tasks</h2>
            <ul className="flex max-h-[430px] flex-col gap-0.5 overflow-y-auto max-[640px]:max-h-[132px]">
              {el.items.map((item, i) => {
                const when = item.due && describeDue(item.due, item.time, today, clock);
                return (
                  <li key={i}>
                    <button
                      type="button"
                      aria-pressed={i === index}
                      onClick={() => {
                        useStore.setState({ dating: { id: el.id, index: i } });
                        setPicking(false);
                      }}
                      className="w-full rounded-[10px] px-2.5 py-2 text-left transition-colors hover:bg-hover aria-pressed:bg-chosen aria-pressed:shadow-chosen"
                    >
                      <span className={`block truncate ${item.done ? "line-through opacity-50" : ""}`}>{item.text}</span>
                      <span
                        className={`block truncate ${SMALL} ${when && when.state !== "later" && !item.done ? "text-bad" : "text-muted"}`}
                      >
                        {when ? when.text : "No date"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <div className="w-[348px] max-w-full p-5 max-[640px]:w-full">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em]">{text}</h2>
              <p className="mt-0.5 text-muted" aria-live="polite">
                {due ? describeDue(due, time, today, clock).text : "Pick a day"}
              </p>
            </div>
            <button type="button" aria-label="Close" onClick={close} className="icon-button -mt-1 -mr-1.5">
              <X size={16} strokeWidth={1.8} />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {quick.map(([name, day]) => (
              <button key={name} type="button" aria-pressed={due === day} onClick={() => setDay(day)} className={`${CHIP} !px-2.5`}>
                {name}
              </button>
            ))}
          </div>

          {picking && time ? (
            <TimePicker time={time} onChange={setTime} onBack={() => setPicking(false)} />
          ) : (
            <Calendar
              key={index}
              chosen={due}
              today={today}
              marked={new Set(el.items.flatMap((item, i) => (item.due && i !== index && !item.done ? [item.due] : [])))}
              onChoose={setDay}
            />
          )}

          <div className="mt-4 border-t border-line pt-4">
            <div className="flex items-center gap-2">
              <Clock size={15} strokeWidth={1.8} className="text-muted" />
              <span className="flex-1">Time</span>
              {time && (
                <button type="button" aria-label="Remove time" onClick={() => setTime(undefined)} className="icon-button !size-8">
                  <X size={14} strokeWidth={1.8} />
                </button>
              )}
              <button
                type="button"
                aria-label={time ? `Change time, ${describeTime(time)}` : "Choose time"}
                aria-expanded={picking}
                onClick={() => {
                  // Starts with a sensible time, so that a click or two are enough.
                  if (!time) setTime(due && due !== today ? "09:00" : fromMinutes(Math.min(Math.floor(toMinutes(clock) / 60) + 1, 23) * 60));
                  setPicking(!picking);
                }}
                className="flex h-9 items-center gap-1.5 rounded-[10px] bg-well pr-2.5 pl-3 font-medium tabular-nums ring-1 ring-tint/[0.09] transition-shadow ring-inset hover:ring-tint/25 aria-expanded:ring-tint/40"
              >
                {time ? describeTime(time) : "Choose"}
                <ChevronDown size={14} strokeWidth={1.8} className={`text-muted transition-transform ${picking ? "rotate-180" : ""}`} />
              </button>
            </div>
            <div className={`mt-2.5 grid grid-cols-5 gap-1 ${picking ? "hidden" : ""}`}>
              {TIMES.map((at) => (
                <button
                  key={at}
                  type="button"
                  aria-pressed={time === at}
                  onClick={() => setTime(at)}
                  className={`${CHIP} !px-0 ${SMALL}`}
                >
                  {describeTime(at).replace(/:00/, "")}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Choice
                label="Repeat"
                icon={Repeat}
                value={item.repeat ?? ""}
                options={[["", "No repeat"], ["day", "Every day"], ["weekdays", "Mon to Fri"], ["week", "Every week"], ["month", "Every month"]]}
                onChange={(value) => set({ due: due ?? today, repeat: REPEATS.find((r) => r === value), monthDay: undefined })}
              />
              <Choice
                label="Reminder"
                icon={Bell}
                value={String(item.remind ?? "")}
                options={[["", "No reminder"], ["0", "On time"], ["10", "10 min early"], ["60", "1 hour early"], ["1440", "1 day early"]]}
                onChange={(value) => void setReminder(value)}
              />
            </div>
            {item.remind !== undefined && (
              <p className={`mt-2 leading-4 text-muted ${SMALL}`}>
                {allowed === "granted"
                  ? "Reminds you while Kept is open in a tab."
                  : "Shows inside Kept while it is open. Allow notifications for this site to see it elsewhere."}
              </p>
            )}
          </div>

          <div className="mt-5 flex items-center justify-between">
            <button
              type="button"
              disabled={!due}
              onClick={() => {
                setDue(el.id, index, {});
                setPicking(false);
              }}
              className="-ml-2.5 h-9 rounded-[9px] px-2.5 text-muted transition-colors hover:bg-hover hover:text-bad disabled:pointer-events-none disabled:opacity-35"
            >
              Remove date
            </button>
            <button
              type="button"
              onClick={close}
              className="h-9 rounded-[10px] bg-ink px-5 font-medium text-on-ink transition-opacity hover:opacity-90"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

type ChoiceProps = {
  label: string;
  icon: LucideIcon;
  value: string;
  options: [value: string, name: string][];
  onChange: (value: string) => void;
};

const Choice = ({ label, icon: Icon, value, options, onChange }: ChoiceProps) => (
  <label className="relative flex h-9 items-center rounded-[10px] bg-well ring-1 ring-tint/[0.09] transition-shadow ring-inset focus-within:ring-tint/40 hover:ring-tint/25">
    <Icon size={14} strokeWidth={1.8} className={`pointer-events-none absolute left-2.5 ${value ? "" : "text-muted"}`} />
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`h-full w-full cursor-pointer appearance-none bg-transparent pr-6 pl-[30px] outline-none [&>option]:bg-raised [&>option]:text-ink ${value ? "font-medium" : "text-muted"}`}
    >
      {options.map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </select>
    <ChevronDown size={14} strokeWidth={1.8} className="pointer-events-none absolute right-2 text-muted" />
  </label>
);

type CalendarProps = {
  chosen: string | undefined;
  today: string;
  /** Days on which other tasks are due. */
  marked: Set<string>;
  onChoose: (day: string) => void;
};

export function Calendar({ chosen, today, marked, onChoose }: CalendarProps) {
  // The day that the arrow keys are on. The calendar shows its month.
  const [at, setAt] = useState(chosen ?? today);
  const [last, setLast] = useState(chosen);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  if (chosen !== last) {
    setLast(chosen);
    if (chosen) setAt(chosen);
  }

  useLayoutEffect(() => {
    if (moved.current) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
    moved.current = false;
  }, [at]);

  const month = at.slice(0, 7);
  const first = new Date(`${month}-01T12:00`);
  const start = addDays(`${month}-01`, -((first.getDay() - firstWeekday() + 7) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));

  const turn = (months: number) => {
    const date = new Date(`${month}-01T12:00`);
    date.setMonth(date.getMonth() + months);
    setAt(dayOf(date));
  };

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    moved.current = true;
    setAt(addDays(at, step));
  }

  return (
    <div className="mt-4">
      <div className="flex items-center">
        <span className="flex-1 font-medium" aria-live="polite">
          {first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
        </span>
        <button type="button" aria-label="Previous month" onClick={() => turn(-1)} className="icon-button">
          <ChevronLeft size={17} strokeWidth={1.8} />
        </button>
        <button type="button" aria-label="Next month" onClick={() => turn(1)} className="icon-button">
          <ChevronRight size={17} strokeWidth={1.8} />
        </button>
      </div>
      <div className={`mt-1.5 grid grid-cols-7 text-center text-faint ${SMALL}`} aria-hidden>
        {days.slice(0, 7).map((day) => (
          <span key={day} className="py-1">
            {new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2)}
          </span>
        ))}
      </div>
      <div key={month} ref={grid} onKeyDown={onKeyDown} className="grid animate-fade grid-cols-7 justify-items-center gap-y-0.5">
        {days.map((day) => {
          const other = day.slice(0, 7) !== month;
          return (
            <button
              key={day}
              type="button"
              aria-label={new Date(`${day}T12:00`).toLocaleDateString(undefined, { dateStyle: "full" })}
              aria-pressed={day === chosen}
              aria-current={day === today ? "date" : undefined}
              data-day={day}
              data-focus={day === at ? "" : undefined}
              tabIndex={day === at ? 0 : -1}
              onClick={() => onChoose(day)}
              className={`relative size-9 rounded-full tabular-nums transition-colors hover:bg-hover aria-pressed:bg-ink aria-pressed:font-semibold aria-pressed:text-on-ink ${
                day === today ? "font-semibold text-bad" : other ? "text-faint/60" : ""
              }`}
            >
              {Number(day.slice(8))}
              {marked.has(day) && (
                <span aria-hidden className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current opacity-60" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
