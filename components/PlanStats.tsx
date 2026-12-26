import { Check, ChevronLeft, ChevronRight, CircleCheck, Clock, Flame, type LucideIcon, Pencil, Plus } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { addDays, describeDay, firstWeekday } from "@/lib/dates";
import {
  daysIn, describeStreak, firstDay, formatHours, habitsOn, hueOf, HUES, isBusy, isComplete, isMet, minutesOf, noteOf, ofHours, type Period, PERIODS, rangeOf, streakOf, sumOf, targetOf, totalsOn,
} from "@/lib/plan";
import type { PlanElement, PlanHabit } from "@/lib/types";
import { HabitIcon, HERO, Segments, SMALL, SOLID, TILE, tint } from "./PlanParts";

const NAMES: Record<Period, string> = { week: "Week", month: "Month", year: "Year" };

type Props = { el: PlanElement; today: string; onEdit: (day: string) => void; onAdd: () => void };

/** Every habit with a box for each day, and in words what was done on one of them. */
export function PlanStats({ el, today, onEdit, onAdd }: Props) {
  const [period, setPeriod] = useState<Period>("week");
  const [day, setDay] = useState(today);
  const start = firstWeekday();
  const [from, to] = rangeOf(period, day, start);
  const days = useMemo(() => daysIn([from, to]), [from, to]);
  const sum = sumOf(el, days, today);
  const share = sum.plan ? Math.min(100, Math.floor((sum.done / sum.plan) * 100)) : 0;
  const short = (date: string) => new Date(`${date}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const name = period === "year" ? from.slice(0, 4) : period === "month" ? new Date(`${from}T12:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : `${short(from)} – ${short(to)}`;
  const go = (way: 1 | -1) => {
    const next = way > 0 ? addDays(to, 1) : rangeOf(period, addDays(from, -1), start)[0];
    // The last day of the period, or today if that is part of it.
    const end = rangeOf(period, next, start)[1];
    setDay(end > today ? today : end);
  };
  const habits = el.habits.filter((habit) => !habit.ended || habit.ended > from);

  if (!el.habits.length) return <Empty onAdd={onAdd} />;
  return (
    <div className="flex min-h-full max-[760px]:flex-col">
      <div className="min-w-0 flex-1 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Segments label="Period" value={period} options={PERIODS.map((one) => [one, NAMES[one]] as const)} onChange={setPeriod} className="max-[560px]:w-full" />
          <div className="ml-auto flex items-center gap-2 max-[560px]:w-full max-[560px]:justify-between">
          <button type="button" aria-label={`Previous ${period}`} onClick={() => go(-1)} className="icon-button"><ChevronLeft size={17} strokeWidth={1.8} /></button>
          <span aria-live="polite" className="min-w-[104px] text-center font-medium">{name}</span>
          <button type="button" aria-label={`Next ${period}`} disabled={to >= today} onClick={() => go(1)} className="icon-button -mr-1.5"><ChevronRight size={17} strokeWidth={1.8} /></button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <Tile icon={Clock} hue={1} value={formatHours(sum.done)} label={sum.plan ? `of ${formatHours(sum.plan)}, ${share}%` : "done"} />
          <Tile icon={CircleCheck} hue={3} value={`${sum.finished}`} label={`of ${sum.counted} ${sum.counted === 1 ? "day" : "days"} finished`} />
          <Tile icon={Flame} hue={0} value={`${streakOf(el, today)}`} label="days in a row" />
        </div>

        <div className="mt-2.5 flex flex-col gap-2.5">
          {habits.length > 1 && <Boxes el={el} days={days} today={today} day={day} period={period} start={start} onDay={setDay} />}
          {habits.map((habit) => <Boxes key={habit.id} el={el} habit={habit} days={days} today={today} day={day} period={period} start={start} onDay={setDay} />)}
          {!habits.length && <p className="py-10 text-center text-muted">There were no habits yet.</p>}
        </div>
        {habits.length > 0 && (
          <div className={`mt-5 flex items-center gap-1.5 text-faint ${SMALL}`} aria-hidden>
            Nothing
            {[0, 0.25, 0.5, 0.75, 1].map((part) => <span key={part} className="size-3 rounded-[3.5px]" style={{ background: fillOf(HUES[3], part) }} />)}
            Finished
          </div>
        )}
      </div>
      <DayPanel el={el} day={day} today={today} onDay={setDay} onEdit={onEdit} />
    </div>
  );
}

const Tile = ({ icon: Icon, hue, value, label }: { icon: LucideIcon; hue: number; value: string; label: string }) => (
  <div className={TILE} style={{ backgroundImage: `radial-gradient(150px 90px at 0 0, ${tint(HUES[hue]!, 12)}, transparent)` }}>
    <Icon size={17} strokeWidth={1.9} style={{ color: HUES[hue] }} />
    <p className="mt-2.5 truncate text-[calc(22px*var(--text))] leading-tight font-bold tracking-[-0.025em] tabular-nums">{value}</p>
    <p className={`mt-0.5 text-muted ${SMALL}`}>{label}</p>
  </div>
);

/** Boxes that get stronger to the right, to show what will be here. */
const Empty = ({ onAdd }: { onAdd: () => void }) => (
  <div className="flex min-h-full flex-col p-5">
    <div className={`${HERO} flex flex-1 flex-col items-center justify-center overflow-hidden text-center`} style={{ backgroundImage: `radial-gradient(520px 300px at 50% 0, ${tint(HUES[3], 13)}, transparent)` }}>
      <div aria-hidden className="grid grid-flow-col grid-rows-5 gap-1.5" style={{ maskImage: "linear-gradient(to right, transparent, black 45%, black 55%, transparent)" }}>
        {Array.from({ length: 80 }, (_, i) => <span key={i} className="size-6 rounded-[7px] max-[560px]:size-4 max-[560px]:rounded-[5px]" style={{ background: fillOf(HUES[3], [0, 0.4, 0, 0.75, 0.15, 1, 0, 0.55, 0.25, 0, 0.9][(i * 7) % 11]!) }} />)}
      </div>
      <h3 className="mt-8 text-[calc(18px*var(--text))] font-semibold tracking-[-0.015em]">Every day gets a box here</h3>
      <p className="mt-1.5 max-w-[380px] text-muted">The more you do, the stronger its colour. See your hours, finished days and streak by week, month and year.</p>
      <button type="button" onClick={onAdd} className={`mt-5 !h-10 !rounded-[12px] !px-5 ${SOLID}`}><Plus size={15} strokeWidth={2} /> Add a habit</button>
    </div>
  </div>
);

/** Darker boxes for more, always with some colour as soon as anything was done. */
const fillOf = (color: string, share: number) => (share ? tint(color, 25 + 75 * share) : tint("var(--color-tint)", 7));

type BoxesProps = { el: PlanElement; habit?: PlanHabit; days: string[]; today: string; day: string; period: Period; start: number; onDay: (day: string) => void };

/** Of one habit, or of all together. */
const Boxes = memo(function Boxes({ el, habit, days, today, day, period, start, onDay }: BoxesProps) {
  const color = habit ? hueOf(habit) : HUES[3];
  const sum = sumOf(el, days, today, habit);
  const streak = streakOf(el, today, habit);
  const first = habit?.since ?? firstDay(el);
  const year = period === "year";
  // Weeks are the columns of a year, so the first one can start later.
  const offset = year ? (new Date(`${days[0]}T12:00`).getDay() - start + 7) % 7 : 0;
  const weeks = Math.ceil((offset + days.length) / 7);
  const name = habit?.name ?? "All together";
  return (
    <section aria-label={name} className={TILE}>
      <div className="flex items-center gap-2.5">
        {habit && <HabitIcon habit={habit} size={26} />}
        <h3 className="min-w-0 truncate font-medium">{name}</h3>
        {streak > 1 && <span className={`shrink-0 text-faint ${SMALL}`}>{describeStreak(streak)}</span>}
        <span className="ml-auto shrink-0 tabular-nums">
          {ofHours(sum.done, 0)[0]} <span className="text-muted">of {formatHours(sum.plan)}</span>
        </span>
      </div>
      <div className={year ? "-mx-1 mt-1 overflow-x-auto px-1 pt-1 pb-1" : "mt-2"}>
        {year && (
          <div className={`relative mb-1 h-4 min-w-[540px] text-faint ${SMALL}`} aria-hidden>
            {days.flatMap((date, i) =>
              date.endsWith("-01") ? [<span key={date} className="absolute" style={{ left: `${(Math.floor((offset + i + 6) / 7) / weeks) * 100}%` }}>{new Date(`${date}T12:00`).toLocaleDateString(undefined, { month: "short" })}</span>] : [],
            )}
          </div>
        )}
        <div
          className={`grid ${year ? "min-w-[540px] grid-flow-col gap-[2.5px]" : period === "month" ? "grid-cols-[repeat(16,minmax(0,1fr))] gap-1 max-[560px]:grid-cols-[repeat(10,minmax(0,1fr))]" : "grid-cols-7 gap-1.5"}`}
          style={year ? { gridTemplateRows: "repeat(7, auto)", gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` } : undefined}
        >
          {days.map((date, i) => {
            const later = date > today;
            const { done, share } = totalsOn(el, date, habit);
            const at = new Date(`${date}T12:00`);
            const words = `${at.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: ${done ? formatHours(done) : "nothing"}`;
            return (
              <button
                key={date}
                type="button"
                disabled={later}
                tabIndex={date === day ? 0 : -1}
                aria-label={`${name}, ${words}`}
                aria-pressed={date === day}
                title={later ? undefined : words}
                onClick={() => onDay(date)}
                className={`${year ? "aspect-square rounded-[3px]" : period === "month" ? "aspect-square rounded-[6px]" : "flex h-11 flex-col items-center justify-center rounded-[9px]"} ${SMALL} leading-tight tabular-nums outline-offset-[1.5px] transition-shadow enabled:hover:ring-2 enabled:hover:ring-tint/30 aria-pressed:outline-[1.5px] aria-pressed:outline-ink ${
                  share > 0.6 ? "text-white" : share ? "text-ink" : "text-muted"
                } ${later || date < first ? "ring-1 ring-tint/[0.07] ring-inset" : ""}`}
                style={{ ...(!later && date >= first && { background: fillOf(color, share) }), ...(year && i === 0 && { gridRowStart: offset + 1 }) }}
              >
                {period === "week" && (
                  <>
                    <span className="opacity-80">{at.toLocaleDateString(undefined, { weekday: "short" })}</span>
                    <span className="font-semibold">{later || date < first ? "" : done ? ofHours(done, 0)[0] : "–"}</span>
                  </>
                )}
                {period === "month" && at.getDate()}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
});

function DayPanel({ el, day, today, onDay, onEdit }: { el: PlanElement; day: string; today: string; onDay: (day: string) => void; onEdit: (day: string) => void }) {
  const habits = habitsOn(el, day).filter((habit) => day >= habit.since || minutesOf(el, habit, day));
  const { done, plan } = totalsOn(el, day);
  const date = new Date(`${day}T12:00`);
  return (
    <aside aria-label="Day" className="w-[272px] shrink-0 bg-well p-5 max-[760px]:w-full">
      <div className="flex items-center">
        <h3 className="flex-1 font-semibold" aria-live="polite">
          {day === today || day === addDays(today, -1) ? describeDay(day, today).text : date.toLocaleDateString(undefined, { weekday: "long" })}
        </h3>
        <button type="button" aria-label="Previous day" onClick={() => onDay(addDays(day, -1))} className="icon-button"><ChevronLeft size={16} strokeWidth={1.8} /></button>
        <button type="button" aria-label="Next day" disabled={day >= today} onClick={() => onDay(addDays(day, 1))} className="icon-button -mr-1.5"><ChevronRight size={16} strokeWidth={1.8} /></button>
      </div>
      <p className="text-muted">{date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}{isBusy(el, day) ? ", busy day" : ""}</p>
      {habits.length ? (
        <>
          <p className="mt-3 text-[calc(22px*var(--text))] font-bold tracking-[-0.02em] tabular-nums">
            {ofHours(done, plan)[0]} <span className="text-[calc(13px*var(--text))] font-medium tracking-normal text-muted">{ofHours(done, plan)[1]}</span>
          </p>
          {isComplete(el, day) && <p className="mt-0.5 flex items-center gap-1 text-good"><Check size={14} strokeWidth={2.2} /> Everything done</p>}
          <ul className="mt-4 flex flex-col gap-3.5">
            {habits.map((habit) => {
              const [value, rest] = ofHours(minutesOf(el, habit, day), targetOf(el, habit, day));
              const note = noteOf(el, habit, day);
              return (
                <li key={habit.id} className="flex gap-2.5">
                  <HabitIcon habit={habit} size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate font-medium">{habit.name}</span>
                      <span className={`shrink-0 tabular-nums ${isMet(el, habit, day) ? "" : "text-muted"}`}>{value} {rest}</span>
                    </div>
                    <p className={`break-words select-text ${note ? "text-muted" : "text-faint"}`}>{note || (minutesOf(el, habit, day) ? "No note" : "Not done")}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={() => onEdit(day)} className="mt-4 -ml-2.5 flex h-8 items-center gap-1.5 rounded-[9px] px-2.5 text-muted transition-colors hover:bg-hover hover:text-ink">
            <Pencil size={13} strokeWidth={1.8} /> Change this day
          </button>
        </>
      ) : (
        <p className="mt-4 text-muted">Nothing was planned on this day.</p>
      )}
    </aside>
  );
}
