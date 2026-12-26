import { Check, Flag, Minus, Pencil, Plus, Timer, Trash2, TrendingUp, Wallet } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { changePlan } from "@/lib/cards";
import { daysBetween, describeDay } from "@/lib/dates";
import { clientsOf, formatMoney, monthOf, monthTotals, parseAmount } from "@/lib/money";
import { activeHabits, formatNumber, formatSpan, HUES, hueOf, MAX_GOALS, standingOf, stepOf } from "@/lib/plan";
import { allMoney } from "@/lib/plan-clock";
import type { MoneyElement, PlanElement, PlanGoal } from "@/lib/types";
import { DateField, SelectField } from "./Fields";
import { CHIP, FIELD, glow, HabitIcon, HERO, intoView, Labelled, QUIET, SMALL, SOLID, tint, TITLE } from "./PlanParts";

const KINDS = [["number", "A number", TrendingUp], ["hours", "Hours of a habit", Timer], ["money", "Monthly income", Wallet], ["once", "Done once", Flag]] as const;
const numberOf = (text: string) => {
  const value = Number(text.replace(/[\s,_]/g, "").replace(/k$/i, "e3"));
  return text.trim() && Number.isFinite(value) ? value : null;
};

type Draft = { id?: string; kind: PlanGoal["kind"]; name: string; target: string; value: string; since: string; until: string; habit: string; card: string; clients: string[] };

export function PlanGoals({ el, shown, today }: { el: PlanElement; shown: PlanElement; today: string }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cards, setCards] = useState<MoneyElement[] | null>(null);
  useEffect(() => {
    let current = true;
    allMoney().then((found) => current && setCards(found), () => current && setCards([]));
    return () => {
      current = false;
    };
  }, []);
  // Near the end of a year, plans are for the next one.
  const year = Number(today.slice(0, 4)) + (today.slice(5) >= "10-01" ? 1 : 0);
  const blank = (): Draft => ({ kind: "number", name: "", target: "", value: "0", since: today, until: `${year}-12-31`, habit: activeHabits(el)[0]?.id ?? "", card: cards?.[0]?.id ?? "", clients: [] });

  function save(goal: PlanGoal) {
    changePlan(el.id, (plan) => ({ ...plan, goals: draft?.id ? plan.goals.map((old) => (old.id === goal.id ? goal : old)) : [...plan.goals, goal] }));
    setDraft(null);
  }
  const setValue = (goal: PlanGoal, value: number) => changePlan(el.id, (plan) => ({ ...plan, goals: plan.goals.map((old) => (old.id === goal.id ? { ...old, value } : old)) }));
  const form = draft && (
    <GoalForm
      draft={draft} el={el} today={today} cards={cards ?? []} onChange={setDraft} onSave={save} onCancel={() => setDraft(null)}
      onDelete={draft.id ? () => {
        changePlan(el.id, (plan) => ({ ...plan, goals: plan.goals.filter((goal) => goal.id !== draft.id) }));
        setDraft(null);
      } : undefined}
    />
  );

  return (
    <div className="p-5">
      <ul className="grid grid-cols-2 gap-2.5 max-[700px]:grid-cols-1">
        {el.goals.map((goal) =>
          draft?.id === goal.id ? (
            <li key={goal.id} className="col-span-full">{form}</li>
          ) : (
            <GoalCard
              key={goal.id} el={shown} goal={goal} today={today} cards={cards} onValue={(value) => setValue(goal, value)}
              onEdit={() => {
                const text = (value: number) => String(goal.kind === "money" ? value / 100 : value);
                setDraft({
                  id: goal.id, kind: goal.kind, name: goal.name, target: text(goal.target), value: String(goal.start), since: goal.since, until: goal.until ?? "",
                  habit: goal.habit ?? "", card: goal.card ?? "", clients: goal.clients ?? [],
                });
              }}
            />
          ),
        )}
      </ul>
      {draft && !draft.id ? (
        <div className={el.goals.length ? "mt-2.5" : ""}>{form}</div>
      ) : !el.goals.length ? (
        <div className={`${HERO} flex flex-col items-center !py-12 text-center`} style={{ backgroundImage: `radial-gradient(460px 220px at 50% 0, ${tint(HUES[1], 14)}, transparent)` }}>
          <div className="flex -space-x-2" aria-hidden>
            {KINDS.map(([kind, , Icon], i) => (
              <span key={kind} className="grid size-12 place-items-center rounded-[15px] bg-raised shadow-chip" style={{ rotate: `${(i - 1.5) * 6}deg`, color: [HUES[1], HUES[3], HUES[2], HUES[5]][i] }}><Icon size={20} strokeWidth={1.8} /></span>
            ))}
          </div>
          <h3 className="mt-6 text-[calc(18px*var(--text))] font-semibold tracking-[-0.015em]">Where do you want to be at the end of the year?</h3>
          <p className="mt-1.5 max-w-[420px] text-muted">Followers, books, hours of a habit or income every month. A line on each bar shows where you should be today.</p>
          <button type="button" onClick={() => setDraft(blank())} className={`mt-5 !h-10 !rounded-[12px] !px-5 ${SOLID}`}><Plus size={15} strokeWidth={2} /> Add a goal</button>
        </div>
      ) : (
        el.goals.length < MAX_GOALS && (
          <button type="button" onClick={() => setDraft(blank())} className="mt-2.5 flex h-11 w-full items-center justify-center gap-1.5 rounded-[14px] text-muted ring-1 ring-tint/[0.08] transition-colors ring-inset hover:bg-hover hover:text-ink">
            <Plus size={15} strokeWidth={1.9} /> Add a goal
          </button>
        )
      )}
    </div>
  );
}

const STATES = {
  done: ["Done", "bg-good/15 text-good"], ahead: ["On time", "bg-good/15 text-good"], behind: ["Behind", "bg-wait/15 text-wait"], open: ["", ""],
} as const;

type CardProps = { el: PlanElement; goal: PlanGoal; today: string; cards: MoneyElement[] | null; onEdit: () => void; onValue: (value: number) => void };

function GoalCard({ el, goal, today, cards, onEdit, onValue }: CardProps) {
  const { value, target, share, expected, state } = standingOf(el, goal, today, cards ?? []);
  const habit = el.habits.find((one) => one.id === goal.habit);
  const card = cards?.find((one) => one.id === goal.card);
  const color = goal.kind === "hours" && habit ? hueOf(habit) : goal.kind === "money" ? "var(--color-money-in)" : HUES[1];
  const show = (amount: number) => (goal.kind === "money" ? formatMoney(amount, card?.currency ?? "USD") : `${formatNumber(amount)}${goal.kind === "hours" ? " h" : ""}`);
  // Without its card there is no income to compare.
  const lost = goal.kind === "money" && cards && !card;
  const [label, look] = lost || (goal.kind === "money" && !cards) ? ["", ""] : STATES[state];
  const step = stepOf(target);
  const about = goal.kind === "money" ? (lost ? "Its Money card is gone. Choose another one." : `This month${goal.clients?.length ? `, from ${goal.clients.join(", ")}` : ""}`)
    : goal.kind === "hours" ? (habit ? `Hours of ${habit.name}` : "Its habit is gone")
    : "";
  const until = goal.until && goal.kind !== "money" ? `until ${describeDay(goal.until, today).text}` : "";
  return (
    <li aria-label={goal.name} className="group flex flex-col rounded-[14px] bg-well p-4">
      <div className="flex items-start gap-2">
        <button type="button" onClick={onEdit} aria-label={`Change ${goal.name}`} className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium">
          <span className="truncate">{goal.name}</span>
          <Pencil size={12} strokeWidth={1.8} className="shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100 max-[700px]:opacity-100" />
        </button>
        {label && <span className={`shrink-0 rounded-full px-2 py-0.5 font-medium ${SMALL} ${look}`}>{label}</span>}
      </div>
      {goal.kind === "once" ? (
        <button
          type="button" role="checkbox" aria-checked={state === "done"} onClick={() => onValue(state === "done" ? 0 : 1)}
          className="mt-3 flex items-center gap-2.5 text-left text-muted transition-colors hover:text-ink"
        >
          <span className={`grid size-6 place-items-center rounded-[8px] ${state === "done" ? "bg-good text-white" : "ring-[1.5px] ring-tint/25 ring-inset"}`}>{state === "done" && <Check size={15} strokeWidth={2.6} />}</span>
          {state === "done" ? "Done" : "Mark as done"}
        </button>
      ) : (
        <>
          <div className="mt-2 flex items-center gap-1">
            <p className="min-w-0 flex-1 truncate text-[calc(22px*var(--text))] font-bold tracking-[-0.02em] tabular-nums">
              {show(value)} <span className="text-[calc(13px*var(--text))] font-medium tracking-normal text-muted">of {show(target)}</span>
            </p>
            {goal.kind === "number" && (
              <>
                <button type="button" aria-label={`Less ${goal.name}`} onClick={() => onValue(value - step)} className="icon-button !rounded-full"><Minus size={14} strokeWidth={2} /></button>
                <Count key={value} name={goal.name} value={value} onValue={onValue} />
                <button type="button" aria-label={`More ${goal.name}`} onClick={() => onValue(value + step)} className="icon-button !rounded-full"><Plus size={14} strokeWidth={2} /></button>
              </>
            )}
          </div>
          <div className="relative mt-3">
            <div className="h-2 overflow-hidden rounded-full bg-tint/[0.08]">
              <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${share * 100}%`, background: color }} />
            </div>
            {expected !== null && state !== "done" && (
              <span title="Where you should be today" className="absolute -top-[3px] h-3.5 w-[2.5px] -translate-x-1/2 rounded-full bg-ink ring-2 ring-raised" style={{ left: `${Math.max(0.6, expected * 100)}%` }} />
            )}
          </div>
        </>
      )}
      <p className={`mt-2.5 text-muted ${SMALL}`}>{[about, until, goal.kind !== "once" && `${Math.floor(share * 100)}%`].filter(Boolean).join(" · ")}</p>
    </li>
  );
}

/** For numbers that jump, such as followers. */
function Count({ name, value, onValue }: { name: string; value: number; onValue: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  const save = () => {
    const next = numberOf(text);
    if (next === null) setText(String(value));
    else if (next !== value) onValue(next);
  };
  return (
    <input
      aria-label={`Now, ${name}`} inputMode="decimal" value={text} onChange={(event) => setText(event.target.value)} onFocus={(event) => event.target.select()} onBlur={save}
      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()} className={`w-[68px] !px-1 text-center tabular-nums ${FIELD}`}
    />
  );
}

type FormProps = {
  draft: Draft; el: PlanElement; today: string; cards: MoneyElement[]; onChange: (draft: Draft) => void; onSave: (goal: PlanGoal) => void; onCancel: () => void; onDelete?: () => void;
};

function GoalForm({ draft, el, today, cards, onChange, onSave, onCancel, onDelete }: FormProps) {
  const set = (change: Partial<Draft>) => onChange({ ...draft, ...change });
  const { kind } = draft;
  const habits = activeHabits(el);
  const card = cards.find((one) => one.id === draft.card);
  const target = kind === "once" ? 1 : kind === "money" ? parseAmount(draft.target) : numberOf(draft.target);
  const start = numberOf(draft.value);
  const ready =
    !!draft.name.trim() && !!target && (kind === "number" ? start !== null && start !== target : target > 0) && (kind !== "hours" || habits.some((habit) => habit.id === draft.habit)) &&
    (kind !== "money" || !!card) && (!draft.until || draft.until >= draft.since);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready || !target) return;
    const old = el.goals.find((goal) => goal.id === draft.id && goal.kind === kind);
    const from = kind === "number" ? start! : 0;
    onSave({
      id: draft.id ?? crypto.randomUUID(), kind, name: draft.name.trim(), target, start: from, value: old?.value ?? from, since: draft.since || el.goals[0]?.since || draft.until,
      ...(draft.until && kind !== "money" && { until: draft.until }), ...(kind === "hours" && { habit: draft.habit }),
      ...(kind === "money" && { card: draft.card, ...(draft.clients.length && { clients: draft.clients }) }),
    });
  };
  const color = kind === "hours" ? HUES[habits.find((habit) => habit.id === draft.habit)?.hue ?? 1]! : kind === "money" ? "var(--color-money-in)" : kind === "once" ? HUES[5] : HUES[1];
  const [, , Icon] = KINDS.find(([one]) => one === kind)!;
  const year = Number(today.slice(0, 4));
  const words = pace(draft, target, start);
  return (
    <form
      ref={intoView} onSubmit={submit} aria-label={draft.id ? "Change the goal" : "New goal"}
      className={`animate-fade ${HERO}`} style={glow(color)}
    >
      <div className="flex items-center gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-[17px] transition-colors" style={{ color, background: tint(color, 16) }}><Icon size={26} strokeWidth={1.8} /></span>
        <div className="min-w-0 flex-1">
          <input
            autoFocus aria-label="Name of the goal" value={draft.name} maxLength={80} onChange={(event) => set({ name: event.target.value })} className={TITLE}
            placeholder={{ number: "Books read", hours: "200 hours of practice", money: "Income from clients", once: "Move to a new flat" }[kind]}
          />
          <p aria-live="polite" className="mt-0.5 truncate text-muted">{words}</p>
        </div>
      </div>
      <div role="radiogroup" aria-label="Kind of goal" className="mt-5 grid grid-cols-4 gap-2 max-[620px]:grid-cols-2">
        {KINDS.map(([one, name, Icon]) => {
          const on = one === kind;
          return (
            <button
              key={one} type="button" role="radio" aria-checked={on} aria-label={name} onClick={() => set({ kind: one })}
              className="flex h-12 items-center gap-2.5 rounded-[13px] bg-tint/[0.045] px-3.5 max-[620px]:gap-1.5 max-[620px]:px-2.5 text-left text-muted ring-1 ring-tint/[0.06] transition-colors ring-inset hover:text-ink aria-checked:font-medium aria-checked:text-ink"
              style={on ? { background: tint(color, 13), boxShadow: `inset 0 0 0 1.5px ${tint(color, 65)}` } : undefined}
            >
              <Icon size={16} strokeWidth={1.9} className="shrink-0" style={on ? { color } : undefined} /> <span className="truncate">{name}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-2.5 gap-y-3.5 max-[620px]:grid-cols-1">
        {kind === "number" && (
          <Labelled name="Where you are now"><input aria-label="Start" inputMode="decimal" value={draft.value} onChange={(event) => set({ value: event.target.value })} onFocus={(event) => event.target.select()} className={BOX} /></Labelled>
        )}
        {kind === "hours" && (
          <Labelled name="Habit">
            <SelectField
              label="Habit" value={draft.habit} none={habits.length ? "Choose a habit" : "Add a habit first"} onChange={(habit) => set({ habit })}
              options={habits.map((habit) => ({ value: habit.id, name: habit.name, about: `${formatSpan(habit.full)} a day`, icon: <HabitIcon habit={habit} size={26} /> }))}
            />
          </Labelled>
        )}
        {kind === "money" && (
          <Labelled name="Money card">
            <SelectField
              label="Money card" value={draft.card} none={cards.length ? "Choose a card" : "Add a Money card first"} onChange={(id) => set({ card: id, clients: [] })}
              options={cards.map((one) => ({
                value: one.id, name: one.title || "Money", about: `${formatMoney(monthTotals(one, monthOf(today)).income, one.currency)} income this month`,
                icon: <span className="grid size-[26px] shrink-0 place-items-center rounded-[8px]" style={{ color: "var(--color-money-in)", background: tint("var(--color-money-in)", 16) }}><Wallet size={14} strokeWidth={1.9} /></span>,
              }))}
            />
          </Labelled>
        )}
        {kind !== "once" && (
          <Labelled name={kind === "hours" ? "Hours in total" : kind === "money" ? `Every month${card ? `, in ${card.currency}` : ""}` : "Your goal"}>
            <input aria-label="Target" inputMode="decimal" placeholder={{ number: "24", hours: "200", money: "0" }[kind]} value={draft.target} onChange={(event) => set({ target: event.target.value })} className={BOX} />
          </Labelled>
        )}
        {kind !== "money" && (
          <>
            <Labelled name="From"><DateField label="From" day={draft.since} today={today} quick={[["Today", today], [`1 Jan ${year + 1}`, `${year + 1}-01-01`]]} onChange={(since) => set({ since })} /></Labelled>
            <Labelled name="Until">
              <DateField label="Until" day={draft.until} today={today} none="No end" quick={[[`End of ${year}`, `${year}-12-31`], [`End of ${year + 1}`, `${year + 1}-12-31`]]} onChange={(until) => set({ until })} />
            </Labelled>
          </>
        )}
      </div>
      {kind === "money" && card && clientsOf(card).length > 0 && (
        <div className="mt-4">
          <p className={`mb-2 text-muted ${SMALL}`}>Whose payments count? {draft.clients.length ? "" : "All income does, until you choose."}</p>
          <div className="flex flex-wrap gap-1.5">
            {clientsOf(card).map((name) => {
              const on = draft.clients.includes(name);
              return <button key={name} type="button" aria-pressed={on} onClick={() => set({ clients: on ? draft.clients.filter((one) => one !== name) : [...draft.clients, name] })} className={CHIP}>{name}</button>;
            })}
          </div>
        </div>
      )}
      <div className="mt-5 flex items-center gap-1">
        {onDelete && (
          <button type="button" onClick={onDelete} className={`-ml-2 flex items-center gap-1.5 ${QUIET} hover:!text-bad`}><Trash2 size={14} strokeWidth={1.8} /> Remove</button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={onCancel} className={QUIET}>Cancel</button>
        <button type="submit" disabled={!ready} className={SOLID}>{draft.id ? "Save" : "Add goal"}</button>
      </div>
    </form>
  );
}

const BOX = "h-11 w-full min-w-0 rounded-[12px] bg-tint/[0.05] px-3.5 font-medium tabular-nums ring-1 ring-tint/[0.07] transition-shadow outline-none ring-inset select-text placeholder:font-normal placeholder:text-faint focus:ring-tint/40";

/** What a goal means for every day, week or month. */
function pace({ kind, since, until }: Draft, target: number | null, start: number | null) {
  if (kind === "money") return "Starts again every month";
  if (kind === "once") return "Tick it off when it is done";
  if (until && until < since) return "The end is before the start";
  const way = target === null ? 0 : Math.abs(target - (kind === "number" ? (start ?? 0) : 0));
  if (!way || !until) return kind === "hours" ? "Counts the hours of a habit" : "Count it up yourself";
  const days = daysBetween(since, until) + 1;
  if (kind === "hours") return `About ${formatSpan(Math.max(1, Math.round((way * 60) / days)))} every day`;
  const [length, word] = way / days >= 1 ? [1, "day"] : (way / days) * 7 >= 1 ? [7, "week"] : [365 / 12, "month"];
  return `About ${formatNumber((way / days) * length)} every ${word}`;
}
