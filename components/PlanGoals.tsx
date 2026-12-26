import { Check, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { changePlan } from "@/lib/cards";
import { describeDay } from "@/lib/dates";
import { clientsOf, formatMoney, parseAmount } from "@/lib/money";
import { activeHabits, formatNumber, HUES, hueOf, MAX_GOALS, standingOf, stepOf } from "@/lib/plan";
import { allMoney } from "@/lib/plan-clock";
import type { MoneyElement, PlanElement, PlanGoal } from "@/lib/types";
import { CHIP, FIELD, intoView, Labelled, QUIET, Segments, SMALL, SOLID } from "./PlanParts";

const KINDS = [["number", "A number"], ["hours", "Hours of a habit"], ["money", "Monthly income"], ["once", "Done once"]] as const;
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
      draft={draft} el={el} cards={cards ?? []} onChange={setDraft} onSave={save} onCancel={() => setDraft(null)}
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
        <div className="rounded-[14px] bg-well p-6 text-center">
          <p className="font-semibold">Where do you want to be at the end of the year?</p>
          <p className="mx-auto mt-1 max-w-[400px] text-muted">Followers, books, hours of a habit or income every month. A line on each bar shows where you should be today.</p>
          <button type="button" onClick={() => setDraft(blank())} className={`mx-auto mt-4 ${SOLID}`}><Plus size={15} strokeWidth={2} /> Add a goal</button>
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
  draft: Draft; el: PlanElement; cards: MoneyElement[]; onChange: (draft: Draft) => void; onSave: (goal: PlanGoal) => void; onCancel: () => void; onDelete?: () => void;
};

function GoalForm({ draft, el, cards, onChange, onSave, onCancel, onDelete }: FormProps) {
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
  const select = `${FIELD} cursor-pointer [&>option]:bg-raised [&>option]:text-ink`;
  return (
    <form ref={intoView} onSubmit={submit} aria-label={draft.id ? "Change the goal" : "New goal"} className="animate-fade rounded-[14px] bg-well p-4 ring-1 ring-tint/[0.08] ring-inset">
      <Segments label="Kind of goal" value={kind} options={KINDS} onChange={(kind) => set({ kind })} className="max-[560px]:grid max-[560px]:grid-cols-2" />
      <div className="mt-4 flex flex-wrap gap-3">
        <Labelled name="Name" className="min-w-[200px] flex-[2]">
          <input
            autoFocus aria-label="Name of the goal" value={draft.name} maxLength={80} onChange={(event) => set({ name: event.target.value })} className={FIELD}
            placeholder={{ number: "Books read", hours: "200 hours of practice", money: "Income from clients", once: "Move to a new flat" }[kind]}
          />
        </Labelled>
        {kind === "number" && (
          <Labelled name="Start" className="w-[92px]"><input aria-label="Start" inputMode="decimal" value={draft.value} onChange={(event) => set({ value: event.target.value })} className={FIELD} /></Labelled>
        )}
        {kind !== "once" && (
          <Labelled name={kind === "hours" ? "Hours" : kind === "money" ? `Every month${card ? `, ${card.currency}` : ""}` : "Goal"} className="w-[128px]">
            <input aria-label="Target" inputMode="decimal" placeholder={kind === "money" ? "0" : "24"} value={draft.target} onChange={(event) => set({ target: event.target.value })} className={FIELD} />
          </Labelled>
        )}
        {kind === "hours" && (
          <Labelled name="Habit" className="min-w-[150px] flex-1">
            <select aria-label="Habit" value={draft.habit} onChange={(event) => set({ habit: event.target.value })} className={select}>
              {!habits.length && <option value="">Add a habit first</option>}
              {habits.map((habit) => <option key={habit.id} value={habit.id}>{habit.name}</option>)}
            </select>
          </Labelled>
        )}
        {kind === "money" && (
          <Labelled name="Money card" className="min-w-[150px] flex-1">
            <select aria-label="Money card" value={draft.card} onChange={(event) => set({ card: event.target.value, clients: [] })} className={select}>
              {!card && <option value="">{cards.length ? "Choose a card" : "Add a Money card first"}</option>}
              {cards.map((one) => <option key={one.id} value={one.id}>{one.title || "Money"}</option>)}
            </select>
          </Labelled>
        )}
      </div>
      {kind === "money" && card && clientsOf(card).length > 0 && (
        <div className="mt-4">
          <p className={`mb-1.5 text-muted ${SMALL}`}>Whose payments count? {draft.clients.length ? "" : "All income does, until you choose."}</p>
          <div className="flex flex-wrap gap-1.5">
            {clientsOf(card).map((name) => {
              const on = draft.clients.includes(name);
              return <button key={name} type="button" aria-pressed={on} onClick={() => set({ clients: on ? draft.clients.filter((one) => one !== name) : [...draft.clients, name] })} className={CHIP}>{name}</button>;
            })}
          </div>
        </div>
      )}
      {kind !== "money" && (
        <div className="mt-4 flex flex-wrap gap-3">
          <Labelled name="From"><input type="date" aria-label="From" required value={draft.since} onChange={(event) => set({ since: event.target.value })} className={FIELD} /></Labelled>
          <Labelled name="Until (optional)"><input type="date" aria-label="Until" value={draft.until} onChange={(event) => set({ until: event.target.value })} className={FIELD} /></Labelled>
        </div>
      )}
      <div className="mt-4 flex items-center gap-1">
        {onDelete && (
          <button type="button" onClick={onDelete} className={`-ml-2 flex items-center gap-1.5 ${QUIET} hover:!text-bad`}><Trash2 size={14} strokeWidth={1.8} /> Remove</button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={onCancel} className={QUIET}>Cancel</button>
        <button type="submit" disabled={!ready} className={SOLID}>{draft.id ? "Save" : "Add"}</button>
      </div>
    </form>
  );
}
