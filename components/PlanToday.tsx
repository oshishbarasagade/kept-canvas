import { Bell, BellOff, ChevronLeft, ChevronRight, Flame, type LucideIcon, Minus, Pause, Pencil, Play, Plus, Square, Sun, Trash2, Zap } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { changePlan } from "@/lib/cards";
import { addDays, describeDay, describeTime, firstWeekday } from "@/lib/dates";
import {
  DAY_MINUTES, daysIn, describeStreak, formatClock, formatHours, formatSpan, habitsOn, HUES, hueOf, iconFor, isBusy, isMet, MAX_HABITS, minutesOf, noteOf, ofHours, rangeOf, shareOf, streakOf, targetOf, totalsOn, withBusy, withHabit,
  withMinutes, withNote, withoutHabit,
} from "@/lib/plan";
import { finishRun, mayNotify, pauseRun, resumeRun, startRun } from "@/lib/plan-clock";
import { elapsedOf, type Run } from "@/lib/plan-run";
import type { PlanElement, PlanHabit } from "@/lib/types";
import { Drop, TimeField } from "./Fields";
import { glow, HabitIcon, HERO, ICONS, intoView, QUIET, Segments, SMALL, SOLID, TILE, TileName, tint, TITLE } from "./PlanParts";

const STEP = 30;
const RADIUS = 42;
const ROUND = 2 * Math.PI * RADIUS;
/** For people who start with an empty card. */
const IDEAS: [name: string, full: number, busy: number][] = [["Exercise", 60, 30], ["Reading", 30, 15], ["Study", 120, 60], ["Learn a language", 60, 30], ["Writing", 60, 30], ["Side project", 120, 60]];

type Draft = Pick<PlanHabit, "name" | "icon" | "hue" | "full" | "busy"> & { id?: string; at: string; /** Until somebody picks one, the icon follows the name. */ own: boolean };

type Props = { el: PlanElement; shown: PlanElement; run: Run | null; now: number; day: string; today: string; onDay: (day: string) => void };

/** `shown` is the card with the time of the clock, `el` the one that is saved. */
export function PlanToday({ el, shown, run, now, day, today, onDay }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  /** The habit that was just finished, which asks what was done. */
  const [asking, setAsking] = useState<string | null>(null);
  const habits = habitsOn(el, day);
  const { done, plan, share } = totalsOn(shown, day);
  const [value, rest] = ofHours(done, plan);
  const streak = streakOf(shown, today);
  const date = new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long" });
  const near = Math.abs(Date.parse(day) - Date.parse(today)) <= 86_400_000;
  const free = [...HUES.keys()].find((hue) => !el.habits.some((habit) => !habit.ended && habit.hue === hue)) ?? el.habits.length % HUES.length;
  const blank = (name = "", full = 60, busy = 30): Draft => ({ name, full, busy, icon: iconFor(name), hue: free, at: "", own: false });

  function save(draft: Draft) {
    const { id, own: _, at, ...rest } = draft;
    const name = rest.name.trim();
    if (!name) return;
    if (at) mayNotify();
    const change = { ...rest, name, at: at || undefined };
    changePlan(el.id, (plan) => (id ? withHabit(plan, id, change, today) : { ...plan, habits: [...plan.habits, { ...change, id: crypto.randomUUID(), since: day < today ? day : today }] }));
    setDraft(null);
  }

  return (
    <div className="p-5">
      <div className={HERO} style={glow(HUES[3])}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4 max-[560px]:gap-x-3">
        <div className="relative grid size-[96px] shrink-0 place-items-center">
          <svg viewBox="0 0 96 96" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="48" cy="48" r={RADIUS} fill="none" strokeWidth="8" className="stroke-tint/[0.08]" />
            <circle
              cx="48" cy="48" r={RADIUS} fill="none" strokeWidth="8" strokeLinecap="round" stroke={HUES[3]} strokeDasharray={ROUND} strokeDashoffset={ROUND * (1 - share)}
              opacity={share ? 1 : 0} className="transition-[stroke-dashoffset] duration-500 ease-out"
            />
          </svg>
          <span className="text-[calc(19px*var(--text))] font-bold tracking-[-0.02em] tabular-nums">{Math.floor(share * 100)}%</span>
        </div>
        <div className="min-w-[180px] flex-1 max-[560px]:min-w-[140px]">
          <div className="-ml-2 flex items-center text-muted">
            <button type="button" aria-label="Previous day" onClick={() => onDay(addDays(day, -1))} className="icon-button !size-7">
              <ChevronLeft size={16} strokeWidth={1.8} />
            </button>
            <span aria-live="polite" className="px-0.5">{near ? `${describeDay(day, today).text}, ${date}` : date}</span>
            <button type="button" aria-label="Next day" disabled={day >= today} onClick={() => onDay(addDays(day, 1))} className="icon-button !size-7">
              <ChevronRight size={16} strokeWidth={1.8} />
            </button>
          </div>
          <p data-testid="plan-total" className="mt-0.5 text-[calc(30px*var(--text))] leading-tight font-bold tracking-[-0.025em] tabular-nums">
            {value} <span className="text-[calc(15px*var(--text))] font-medium tracking-normal text-muted">{rest}</span>
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-muted">
            <Flame size={14} strokeWidth={1.9} style={streak ? { color: HUES[0] } : undefined} />
            {streak ? describeStreak(streak) : "Finish a day to start a streak"}
          </p>
        </div>
        <Segments
          label="Kind of day"
          value={isBusy(el, day) ? "busy" : "full"}
          options={[["full", "Full day"], ["busy", "Busy day"]]}
          onChange={(kind) => changePlan(el.id, (plan) => withBusy(plan, day, kind === "busy"))}
          className="max-[560px]:w-full"
        />
      </div>
      <Week el={shown} day={day} today={today} onDay={onDay} />
      </div>

      <ul className={`flex flex-col gap-2 ${habits.length ? "mt-3" : ""}`}>
        {habits.map((habit) =>
          draft?.id === habit.id ? (
            <li key={habit.id}>
              <HabitForm
                draft={draft} onChange={setDraft} onSave={save} onCancel={() => setDraft(null)}
                onDelete={() => {
                  changePlan(el.id, (plan) => withoutHabit(plan, habit.id, today));
                  setDraft(null);
                }}
              />
            </li>
          ) : (
            <Row
              key={habit.id}
              el={el} shown={shown} habit={habit} day={day} now={now} run={day === today && run?.plan === el.id && run.habit === habit.id ? run : null}
              canStart={day === today} asking={asking === habit.id} onAsked={() => setAsking(null)}
              onEdit={() => setDraft({ ...habit, at: habit.at ?? "", own: true })}
              onFinish={() => void finishRun().then((saved) => saved && setAsking(habit.id))}
            />
          ),
        )}
      </ul>

      {draft && !draft.id ? (
        <div className="mt-2">
          <HabitForm draft={draft} onChange={setDraft} onSave={save} onCancel={() => setDraft(null)} />
        </div>
      ) : !habits.length ? (
        <div className="mt-5">
          <h3 className="text-[calc(17px*var(--text))] font-semibold tracking-[-0.015em]">What do you want to do every day?</h3>
          <p className="mt-0.5 text-muted">Pick one to start with. On busy days the smaller goal is enough to keep your streak.</p>
          <div className="mt-3.5 grid grid-cols-3 gap-2.5 max-[620px]:grid-cols-2">
            {IDEAS.map(([name, full, busy], hue) => (
              <button
                key={name} type="button" onClick={() => setDraft({ ...blank(name, full, busy), hue })}
                className="group/idea relative flex flex-col items-start rounded-[16px] bg-tint/[0.04] p-3.5 text-left ring-1 ring-tint/[0.06] transition-[background-color,translate] duration-150 ring-inset hover:-translate-y-0.5 hover:bg-tint/[0.075]"
                style={{ backgroundImage: `radial-gradient(180px 120px at 0 0, ${tint(HUES[hue]!, 12)}, transparent)` }}
              >
                <HabitIcon habit={{ icon: iconFor(name), hue }} size={36} />
                <span className="mt-2.5 max-w-full truncate text-[calc(14px*var(--text))] font-semibold">{name}</span>
                <span className={`mt-0.5 text-muted ${SMALL}`}>{formatSpan(full)}, busy day {formatSpan(busy)}</span>
                <span aria-hidden className="absolute top-3.5 right-3.5 grid size-7 place-items-center rounded-full bg-tint/[0.07] text-muted transition-colors group-hover/idea:bg-ink group-hover/idea:text-on-ink"><Plus size={14} strokeWidth={2.2} /></span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setDraft(blank())} className="mt-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-[16px] bg-ink font-semibold text-on-ink transition-opacity hover:opacity-90">
            <Plus size={16} strokeWidth={2.2} /> Your own
          </button>
        </div>
      ) : (
        el.habits.filter((habit) => !habit.ended).length < MAX_HABITS && (
          <button type="button" onClick={() => setDraft(blank())} className="mt-2 flex h-11 w-full items-center justify-center gap-1.5 rounded-[14px] text-muted ring-1 ring-tint/[0.08] transition-colors ring-inset hover:bg-hover hover:text-ink">
            <Plus size={15} strokeWidth={1.9} /> Add a habit
          </button>
        )
      )}
    </div>
  );
}

/** The days around `day`, each with a ring for how much of it is done. */
function Week({ el, day, today, onDay }: { el: PlanElement; day: string; today: string; onDay: (day: string) => void }) {
  return (
    <div role="group" aria-label="Week" className="mt-4 grid grid-cols-7 gap-1.5 border-t border-line pt-3 max-[560px]:gap-0.5">
      {daysIn(rangeOf("week", day, firstWeekday())).map((date) => {
        const at = new Date(`${date}T12:00`);
        const share = date > today ? 0 : totalsOn(el, date).share;
        return (
          <button
            key={date} type="button" disabled={date > today} aria-pressed={date === day} onClick={() => onDay(date)}
            aria-label={`${at.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, ${Math.floor(share * 100)}%`}
            className="flex flex-col items-center gap-1.5 rounded-[13px] py-2 text-muted transition-colors enabled:hover:bg-hover disabled:opacity-40 aria-pressed:bg-tint/[0.08] aria-pressed:text-ink"
          >
            <span className={SMALL}>{at.toLocaleDateString(undefined, { weekday: "short" })}</span>
            <span className="grid size-8 place-items-center rounded-full p-[2.5px]" style={{ background: `conic-gradient(${HUES[3]} ${share * 360}deg, ${tint("var(--color-tint)", 10)} 0)` }}>
              <span className={`grid size-full place-items-center rounded-full bg-raised font-medium tabular-nums ${date === today ? "text-ink" : ""} ${SMALL}`}>{at.getDate()}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

type RowProps = {
  el: PlanElement; shown: PlanElement; habit: PlanHabit; day: string; now: number; run: Run | null; canStart: boolean; asking: boolean;
  onAsked: () => void; onEdit: () => void; onFinish: () => void;
};

function Row({ el, shown, habit, day, now, run, canStart, asking, onAsked, onEdit, onFinish }: RowProps) {
  const color = hueOf(habit);
  const minutes = minutesOf(shown, habit, day);
  const saved = minutesOf(el, habit, day);
  const target = targetOf(el, habit, day);
  const met = target > 0 && isMet(shown, habit, day);
  const [value, rest] = ofHours(minutes, target);
  const going = !!run && run.since !== null;
  const step = (way: 1 | -1) => changePlan(el.id, (plan) => {
    const old = minutesOf(plan, habit, day);
    // To the next half hour, also after the clock added an uneven time.
    return withMinutes(plan, habit.id, day, way > 0 ? Math.floor(old / STEP) * STEP + STEP : Math.ceil(old / STEP) * STEP - STEP);
  });
  return (
    <li
      aria-label={habit.name}
      className="group rounded-[14px] bg-well p-3 transition-shadow"
      style={run ? { boxShadow: `inset 0 0 0 1.5px ${tint(color, 60)}` } : undefined}
    >
      <div className="flex items-center gap-3 max-[560px]:flex-wrap">
        <HabitIcon habit={habit} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <button type="button" onClick={onEdit} aria-label={`Change ${habit.name}`} className="flex min-w-0 items-center gap-1.5 text-left font-medium">
              <span className="truncate">{habit.name}</span>
              <Pencil size={12} strokeWidth={1.8} className="shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100 max-[560px]:opacity-100" />
            </button>
            {habit.at && canStart && !met && !run && (
              <span className={`ml-1 flex items-center gap-1 text-faint ${SMALL}`}><Bell size={11} strokeWidth={1.9} /> {describeTime(habit.at)}</span>
            )}
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-tint/[0.08]">
            <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${shareOf(shown, habit, day) * 100}%`, background: color }} />
          </div>
        </div>
        <div className="flex items-center gap-1 max-[560px]:w-full max-[560px]:justify-end">
          <button type="button" aria-label={`Half an hour less ${habit.name}`} disabled={!saved} onClick={() => step(-1)} className="icon-button !rounded-full">
            <Minus size={15} strokeWidth={2} />
          </button>
          <span data-testid="hours" className={`w-[76px] text-center tabular-nums ${met ? "font-semibold" : ""}`}>
            {run ? formatClock(minutes) : value} <span className="font-normal text-muted">{rest}</span>
          </span>
          <button type="button" aria-label={`Half an hour more ${habit.name}`} disabled={minutes >= DAY_MINUTES} onClick={() => step(1)} className="icon-button !rounded-full">
            <Plus size={15} strokeWidth={2} />
          </button>
          {canStart && !run && (
            <button
              type="button"
              aria-label={`Start ${habit.name}`}
              onClick={() => void startRun(el, habit)}
              className="ml-1.5 flex h-9 w-[84px] items-center justify-center gap-1.5 rounded-full font-medium transition-[filter] hover:brightness-110"
              style={{ color, background: tint(color, 16) }}
            >
              <Play size={13} fill="currentColor" strokeWidth={0} /> Start
            </button>
          )}
        </div>
      </div>
      {run && (
        <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
          <span className={`size-2 rounded-full ${going ? "animate-pulse" : "opacity-40"}`} style={{ background: color }} />
          <span role="timer" aria-label="Time of the clock" className="text-[calc(20px*var(--text))] font-semibold tracking-[-0.02em] tabular-nums">{stopwatch(elapsedOf(run, now))}</span>
          <span className="flex-1 truncate text-muted">{going ? "" : "Paused"}</span>
          <button type="button" onClick={going ? pauseRun : resumeRun} className={`flex items-center gap-1.5 ${QUIET}`}>
            {going ? <Pause size={13} fill="currentColor" strokeWidth={0} /> : <Play size={13} fill="currentColor" strokeWidth={0} />}
            {going ? "Pause" : "Continue"}
          </button>
          <button type="button" onClick={onFinish} className={SOLID}>
            <Square size={11} fill="currentColor" strokeWidth={0} /> Stop
          </button>
        </div>
      )}
      {!run && (saved > 0 || asking || noteOf(el, habit, day)) && <Note key={`${day}${asking}`} el={el} habit={habit} day={day} focus={asking} onDone={onAsked} />}
    </li>
  );
}

/** Milliseconds as "1:04:09" */
export function stopwatch(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${formatClock(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function Note({ el, habit, day, focus, onDone }: { el: PlanElement; habit: PlanHabit; day: string; focus: boolean; onDone: () => void }) {
  const saved = noteOf(el, habit, day);
  const [text, setText] = useState(saved);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) field.current?.focus();
  }, [focus]);
  return (
    <input
      ref={field}
      aria-label={`What you did, ${habit.name}`}
      placeholder="What did you do?"
      value={text}
      maxLength={300}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        if (text.trim() !== saved) changePlan(el.id, (plan) => withNote(plan, habit.id, day, text));
        if (focus) onDone();
      }}
      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      className="mt-1.5 -mb-1 ml-9 h-8 w-[calc(100%-36px)] rounded-[8px] bg-transparent px-3 text-muted transition-colors outline-none select-text placeholder:text-faint hover:bg-hover focus:bg-hover focus:text-ink"
    />
  );
}

type FormProps = { draft: Draft; onChange: (draft: Draft) => void; onSave: (draft: Draft) => void; onCancel: () => void; onDelete?: () => void };

function HabitForm({ draft, onChange, onSave, onCancel, onDelete }: FormProps) {
  const set = (change: Partial<Draft>) => onChange({ ...draft, ...change });
  const color = hueOf(draft);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(draft);
  };
  return (
    <form
      ref={intoView} onSubmit={submit} aria-label={draft.id ? "Change the habit" : "New habit"}
      className={`animate-fade ${HERO}`} style={glow(color)}
    >
      <div className="flex items-center gap-4">
        <Drop
          label="Icon and colour" width={300} className="group/icon relative shrink-0 rounded-[17px] outline-offset-4"
          face={
            <>
              <HabitIcon habit={draft} size={56} />
              <span className="absolute -right-1 -bottom-1 grid size-[22px] place-items-center rounded-full bg-raised text-muted shadow-chip transition-colors group-hover/icon:text-ink"><Pencil size={11} strokeWidth={2} /></span>
            </>
          }
        >
          {() => <LookChoice draft={draft} onChange={set} />}
        </Drop>
        <div className="min-w-0 flex-1">
          <input
            autoFocus
            aria-label="Name of the habit"
            placeholder="Name your habit"
            value={draft.name}
            maxLength={80}
            onChange={(event) => set({ name: event.target.value, ...(!draft.own && { icon: iconFor(event.target.value) }) })}
            className={TITLE}
          />
          <p className="mt-0.5 text-muted">{weekWords(draft)}</p>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2.5 max-[620px]:grid-cols-1">
        <Length name="Full day" icon={Sun} color={color} minutes={draft.full} least={15} onChange={(full) => set({ full, busy: Math.min(draft.busy, full) })} />
        <Length name="Busy day" icon={Zap} color={color} minutes={draft.busy} least={0} most={draft.full} onChange={(busy) => set({ busy })} />
        <TimeField
          label="Remind me at" time={draft.at} none="No reminder" onChange={(at) => set({ at })}
          className={`${TILE} text-left transition-colors outline-none hover:bg-tint/[0.08] focus-visible:ring-tint/40 aria-expanded:ring-tint/25`}
          face={
            <>
              <TileName icon={draft.at ? Bell : BellOff} color={draft.at ? color : undefined}>Reminder</TileName>
              <span className={`mt-2 flex h-8 items-center ${draft.at ? VALUE : "font-medium text-muted"}`}>{draft.at ? describeTime(draft.at) : "Choose a time"}</span>
            </>
          }
        />
      </div>
      <div className="mt-5 flex items-center gap-1">
        {onDelete && (
          <button type="button" onClick={onDelete} className={`-ml-2 flex items-center gap-1.5 ${QUIET} hover:!text-bad`}>
            <Trash2 size={14} strokeWidth={1.8} /> Remove
          </button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={onCancel} className={QUIET}>Cancel</button>
        <button type="submit" disabled={!draft.name.trim()} className={SOLID}>{draft.id ? "Save" : "Add habit"}</button>
      </div>
    </form>
  );
}

const VALUE = "text-[calc(18px*var(--text))] font-semibold tracking-[-0.02em] tabular-nums";

const weekWords = ({ full, busy }: Draft) => `${formatHours(full * 7)} in a full week${busy ? `, ${formatSpan(busy)} is enough on a busy day` : ", none on a busy day"}`;

function LookChoice({ draft, onChange }: { draft: Draft; onChange: (change: Partial<Draft>) => void }) {
  const color = hueOf(draft);
  return (
    <div className="p-4">
      <p className={`text-muted ${SMALL}`}>Colour</p>
      <div role="radiogroup" aria-label="Colour of the habit" className="mt-2 flex justify-between">
        {HUES.map((color, hue) => (
          <button
            key={color} type="button" role="radio" aria-checked={draft.hue === hue} aria-label={`Colour ${hue + 1}`} onClick={() => onChange({ hue })}
            className="size-6 rounded-full outline-offset-2 transition-transform hover:scale-110 aria-checked:outline-2" style={{ background: color, outlineColor: color }}
          />
        ))}
      </div>
      <p className={`mt-4 text-muted ${SMALL}`}>Icon</p>
      <div role="radiogroup" aria-label="Icon" className="mt-1.5 -ml-1 grid grid-cols-6 gap-1">
        {Object.entries(ICONS).map(([name, Icon]) => {
          const on = draft.icon === name;
          return (
            <button
              key={name} type="button" role="radio" aria-checked={on} aria-label={name} onClick={() => onChange({ icon: name, own: true })}
              className="grid h-10 place-items-center rounded-[11px] text-muted transition-colors hover:bg-hover hover:text-ink" style={on ? { color, background: tint(color, 18) } : undefined}
            >
              <Icon size={18} strokeWidth={1.7} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

type LengthProps = { name: string; icon: LucideIcon; color: string; minutes: number; least: number; most?: number; onChange: (minutes: number) => void };

function Length({ name, icon, color, minutes, least, most = DAY_MINUTES, onChange }: LengthProps) {
  // Small steps for short habits, half hours for the rest.
  const less = Math.max(least, minutes - (minutes <= 60 ? 15 : 30));
  const more = Math.min(most, minutes + (minutes < 60 ? 15 : 30));
  const round = "grid size-8 shrink-0 place-items-center rounded-full bg-tint/[0.07] transition-colors enabled:hover:bg-tint/[0.14] disabled:opacity-35";
  return (
    <div className={TILE}>
      <TileName icon={icon} color={color}>{name}</TileName>
      <div className="mt-2 flex items-center gap-2">
        <span className={`min-w-0 flex-1 truncate ${VALUE}`}>{minutes ? formatSpan(minutes) : "Off"}</span>
        <button type="button" aria-label={`Less on a ${name.toLowerCase()}`} disabled={minutes <= least} onClick={() => onChange(less)} className={round}><Minus size={14} strokeWidth={2.2} /></button>
        <button type="button" aria-label={`More on a ${name.toLowerCase()}`} disabled={minutes >= most} onClick={() => onChange(more)} className={round}><Plus size={14} strokeWidth={2.2} /></button>
      </div>
    </div>
  );
}
