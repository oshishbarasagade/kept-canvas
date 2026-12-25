import {
  Briefcase, Bus, CalendarDays, ChartLine, ChevronDown, ChevronLeft, ChevronRight, CircleDashed, Clapperboard, Gift, GraduationCap, HeartPulse,
  House, Laptop, type LucideIcon, Plane, Receipt, Repeat, ShoppingBag, Store, Trash2, UserRound, Utensils, X,
} from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { changeMoney } from "@/lib/cards";
import { describeDay } from "@/lib/dates";
import {
  byCategory, byClient, CATEGORIES, clientsOf, CURRENCIES, entriesIn, formatMoney, monthName, monthOf, monthTotals, parseAmount, sameClient, shiftMonth, totalsOf, withEntry, withoutEntry,
} from "@/lib/money";
import { useStore } from "@/lib/store";
import type { MoneyElement, MoneyEntry, MoneyKind } from "@/lib/types";
import { Calendar } from "./DatesDialog";
import { Dialog } from "./Dialog";

const ICONS: Record<string, LucideIcon> = {
  Food: Utensils, Home: House, Bills: Receipt, Transport: Bus, Shopping: ShoppingBag, Health: HeartPulse, Education: GraduationCap,
  Fun: Clapperboard, Travel: Plane, Salary: Briefcase, Freelance: Laptop, Business: Store, Investments: ChartLine, Gift,
};
const KINDS: Record<MoneyKind, { label: string; bar: string }> = {
  out: { label: "Expense", bar: "bg-money-out" },
  in: { label: "Income", bar: "bg-money-in" },
};
const SMALL = "text-[calc(11.5px*var(--text))]";
const FIELD = "h-9 rounded-[9px] bg-well ring-1 ring-tint/[0.09] transition-shadow outline-none ring-inset placeholder:text-faint focus:ring-tint/30";
const NOTHING = new Set<string>();

/** Income and expenses of a card, one month at a time. */
export function MoneyDialog({ id }: { id: string }) {
  const el = useStore((s) => s.elements[id]);
  const today = useStore((s) => s.today);
  const [month, setMonth] = useState(monthOf(today));
  const [editing, setEditing] = useState<MoneyEntry | null>(null);
  // A new form for every entry, so that nothing of the last one is left.
  const [round, setRound] = useState(0);
  const [kind, setKind] = useState<MoneyKind>("out");
  const [title, setTitle] = useState(el?.type === "money" ? el.title : "");
  if (el?.type !== "money") return null;

  // Once, when it is done, so that it is a single undo step.
  const rename = () => title.trim() !== el.title && changeMoney(id, { title: title.trim() });
  const close = () => {
    rename();
    useStore.setState({ moneyId: null });
  };
  const money = (amount: number) => formatMoney(amount, el.currency);
  const entries = entriesIn(el.entries, month);
  const { income, spent, left } = totalsOf(entries);
  const go = (to: string) => {
    setMonth(to);
    setEditing(null);
  };
  const currencies: string[] = CURRENCIES.includes(el.currency as never) ? [...CURRENCIES] : [el.currency, ...CURRENCIES];

  function save(entry: MoneyEntry) {
    changeMoney(id, { entries: withEntry((el as MoneyElement).entries, entry, month) });
    setKind(entry.kind);
    setRound(round + 1);
    go(monthOf(entry.day));
  }

  return (
    <Dialog label="Money" onClose={close} className="m-auto w-[820px] overflow-hidden">
      <div className="flex max-h-[calc(100dvh-32px)] flex-col">
        <div className="flex items-center gap-2 border-b border-line py-3 pr-3.5 pl-5">
          <input
            aria-label="Name"
            placeholder="Money"
            value={title}
            maxLength={200}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={rename}
            className="min-w-0 flex-1 bg-transparent text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em] outline-none select-text placeholder:text-ink"
          />
          <label className="relative flex h-8 items-center rounded-[9px] transition-colors hover:bg-hover">
            <select
              aria-label="Currency"
              value={el.currency}
              onChange={(event) => changeMoney(id, { currency: event.target.value })}
              className="h-full cursor-pointer appearance-none rounded-[9px] bg-transparent pr-7 pl-2.5 text-muted outline-none [&>option]:bg-raised [&>option]:text-ink"
            >
              {currencies.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
            <ChevronDown size={14} strokeWidth={1.8} className="pointer-events-none absolute right-2 text-muted" />
          </label>
          <button type="button" aria-label="Close" onClick={close} className="icon-button">
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <div className="flex min-h-0 overflow-y-auto max-[760px]:flex-col">
          <div className="w-[380px] shrink-0 p-5 max-[760px]:w-full">
            <div className="flex items-center">
              <h2 className="flex-1 font-semibold" aria-live="polite">{monthName(month)}</h2>
              {month !== monthOf(today) && (
                <button type="button" onClick={() => go(monthOf(today))} className="mr-1 h-8 rounded-[9px] px-2.5 text-muted transition-colors hover:bg-hover hover:text-ink">
                  This month
                </button>
              )}
              <button type="button" aria-label="Previous month" onClick={() => go(shiftMonth(month, -1))} className="icon-button">
                <ChevronLeft size={17} strokeWidth={1.8} />
              </button>
              <button type="button" aria-label="Next month" onClick={() => go(shiftMonth(month, 1))} className="icon-button -mr-1.5">
                <ChevronRight size={17} strokeWidth={1.8} />
              </button>
            </div>

            <p data-testid="money-left" className="mt-2 text-[calc(30px*var(--text))] leading-tight font-bold tracking-[-0.02em] break-words select-text">{money(left)}</p>
            <p className="text-muted">{left < 0 ? "more spent than earned" : "left"}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Total label="Income" bar="bg-money-in" value={money(income)} />
              <Total label="Expenses" bar="bg-money-out" value={money(spent)} />
            </div>

            <Months el={el} month={month} money={money} onChoose={go} />
            <Clients el={el} month={month} money={money} />
            <Spending entries={entries} spent={spent} money={money} />
          </div>

          <div className="min-w-0 flex-1 bg-well p-5">
            <EntryForm
              key={`${editing?.id} ${month} ${round}`}
              entry={editing}
              kind={kind}
              currency={el.currency}
              others={el.entries}
              today={today}
              day={month === monthOf(today) ? today : `${month}-01`}
              onSave={save}
              onCancel={() => setEditing(null)}
            />
            <h3 className={`mt-6 mb-1 font-medium text-muted ${SMALL}`}>{monthName(month)}</h3>
            {!entries.length && <p className="py-2 leading-5 text-muted">Nothing yet. Add your first income or expense above.</p>}
            <ul>
              {entries.map((entry) => (
                <Row
                  key={entry.id}
                  entry={entry}
                  today={today}
                  value={money(entry.amount)}
                  active={entry.id === editing?.id}
                  onEdit={() => setEditing(entry)}
                  onDelete={() => {
                    changeMoney(id, { entries: withoutEntry(el.entries, entry.id, month) });
                    setEditing(null);
                  }}
                />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

const Total = ({ label, bar, value }: { label: string; bar: string; value: string }) => (
  <div className="min-w-0 rounded-[12px] bg-well px-3 py-2.5">
    <p className={`flex items-center gap-1.5 text-muted ${SMALL}`}>
      <span className={`size-2 rounded-full ${bar}`} />
      {label}
    </p>
    <p className="mt-0.5 truncate font-semibold select-text" title={value}>{value}</p>
  </div>
);

/** Six months side by side. A click opens one of them. */
function Months({ el, month, money, onChoose }: { el: MoneyElement; month: string; money: (amount: number) => string; onChoose: (month: string) => void }) {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5)).map((name) => ({ name, ...monthTotals(el, name) }));
  const most = Math.max(...months.flatMap((m) => [m.income, m.spent]));
  if (!most) return null;
  const height = (amount: number) => (amount ? `max(3px, ${(amount / most) * 100}%)` : "0");
  return (
    <section aria-label="Last six months" className="mt-5">
      <h3 className={`mb-2 font-medium text-muted ${SMALL}`}>Six months</h3>
      <div className="grid grid-cols-6 gap-1">
        {months.map(({ name, income, spent }, i) => (
          <button
            key={name}
            type="button"
            aria-label={`${monthName(name)}: income ${money(income)}, expenses ${money(spent)}`}
            aria-pressed={name === month}
            onClick={() => onChoose(name)}
            className="group relative rounded-[9px] px-1 pt-2 pb-1 text-muted transition-colors hover:bg-hover aria-pressed:font-semibold aria-pressed:text-ink"
          >
            <span className="flex h-[72px] items-end justify-center gap-0.5 border-b border-line">
              <span className="w-3 rounded-t-[4px] bg-money-in" style={{ height: height(income) }} />
              <span className="w-3 rounded-t-[4px] bg-money-out" style={{ height: height(spent) }} />
            </span>
            <span className={`mt-1 block ${SMALL}`}>{monthName(name, "short")}</span>
            <span
              aria-hidden
              className={`pointer-events-none absolute bottom-full z-10 hidden w-max rounded-[9px] bg-tip px-2.5 py-2 text-left font-normal text-white shadow-float group-hover:block group-focus-visible:block ${SMALL} ${i < 2 ? "left-0" : i > 3 ? "right-0" : "left-1/2 -translate-x-1/2"}`}
            >
              <b className="block font-semibold">{monthName(name)}</b>
              <span className="mt-1 flex items-center gap-1.5"><i className="size-2 rounded-full bg-money-in" />Income {money(income)}</span>
              <span className="flex items-center gap-1.5"><i className="size-2 rounded-full bg-money-out" />Expenses {money(spent)}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Spending({ entries, spent, money }: { entries: MoneyEntry[]; spent: number; money: (amount: number) => string }) {
  const list = byCategory(entries);
  if (!list.length) return null;
  return (
    <section aria-label="Where it went" className="mt-5">
      <h3 className={`mb-1.5 font-medium text-muted ${SMALL}`}>Where it went</h3>
      <ul className="flex flex-col gap-2.5">
        {list.map(([category, amount]) => (
          <li key={category}>
            <span className="flex gap-2">
              <span className="flex-1 truncate">{category}</span>
              <span className="text-muted tabular-nums">{Math.round((amount / spent) * 100)}%</span>
              <span className="min-w-[72px] text-right font-medium tabular-nums">{money(amount)}</span>
            </span>
            <span className="mt-1 block h-1 rounded-full bg-tint/[0.08]">
              <span className="block h-full rounded-full bg-money-out" style={{ width: `max(4px, ${(amount / list[0]![1]) * 100}%)` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Clients({ el, month, money }: { el: MoneyElement; month: string; money: (amount: number) => string }) {
  const list = byClient(el.entries, month);
  if (!list.length) return null;
  const most = Math.max(list[0]!.paid, 1);
  return (
    <section aria-label="Clients" className="mt-5">
      <h3 className={`mb-1.5 font-medium text-muted ${SMALL}`}>Clients</h3>
      <ul className="flex flex-col gap-2.5">
        {list.map(({ client, paid, total }) => (
          <li key={client}>
            <span className="flex gap-2">
              <span className="min-w-0 flex-1 truncate" title={client}>{client}</span>
              <span className="font-medium tabular-nums">{money(paid)}</span>
            </span>
            <span className="mt-1 block h-1 rounded-full bg-tint/[0.08]">
              {paid > 0 && <span className="block h-full rounded-full bg-money-in" style={{ width: `max(4px, ${(paid / most) * 100}%)` }} />}
            </span>
            {total !== paid && <span className={`mt-1 block text-muted ${SMALL}`}>{money(total)} in total so far</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

type FormProps = {
  entry: MoneyEntry | null;
  kind: MoneyKind;
  currency: string;
  /** The entries there are, for the names of their clients. */
  others: MoneyEntry[];
  today: string;
  day: string;
  onSave: (entry: MoneyEntry) => void;
  onCancel: () => void;
};

function EntryForm({ entry, currency, others, today, onSave, onCancel, ...start }: FormProps) {
  const [kind, setKind] = useState(entry?.kind ?? start.kind);
  const [text, setText] = useState(entry ? String(entry.amount / 100) : "");
  const [category, setCategory] = useState(entry?.category ?? CATEGORIES[kind][0]!);
  const [client, setClient] = useState(entry?.client ?? "");
  const names = useId();
  const [note, setNote] = useState(entry?.note ?? "");
  const [day, setDay] = useState(entry?.day ?? start.day);
  const [monthly, setMonthly] = useState(!!entry?.monthly);
  const [picking, setPicking] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const amount = parseAmount(text);
  const wrong = text.trim() !== "" && amount === null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (amount === null) return field.current?.focus();
    // Without this entry, so that a wrong spelling can still be corrected.
    const who = sameClient(others.filter((other) => other.id !== entry?.id), client);
    onSave({
      id: entry?.id ?? crypto.randomUUID(), kind, amount, category, note: note.trim(), day,
      ...(who && { client: who }),
      ...(monthly && { monthly }), ...(monthly && entry?.until && { until: entry.until }),
    });
  }

  return (
    <form onSubmit={submit} aria-label={entry ? "Change entry" : "New entry"}>
      <div role="radiogroup" aria-label="Kind" className="grid grid-cols-2 rounded-[11px] bg-well p-[3px]">
        {(["out", "in"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={kind === value}
            onClick={() => {
              if (kind === value) return;
              setKind(value);
              setCategory(CATEGORIES[value][0]!);
            }}
            className="flex h-8 items-center justify-center gap-2 rounded-[8px] text-muted transition-colors hover:text-ink aria-checked:bg-chosen aria-checked:font-medium aria-checked:text-ink aria-checked:shadow-chosen"
          >
            <span className={`size-2 rounded-full ${KINDS[value].bar}`} />
            {KINDS[value].label}
          </button>
        ))}
      </div>

      <div className="mt-2.5 flex gap-2">
        <input
          ref={field}
          data-focus
          autoFocus
          aria-label={`Amount in ${currency}`}
          aria-invalid={wrong}
          inputMode="decimal"
          autoComplete="off"
          placeholder={formatMoney(0, currency)}
          value={text}
          maxLength={20}
          onChange={(event) => setText(event.target.value)}
          className={`${FIELD} w-[132px] shrink-0 px-3 font-semibold select-text aria-invalid:ring-bad`}
        />
        <input
          aria-label="Note"
          placeholder="What for? (optional)"
          value={note}
          maxLength={200}
          onChange={(event) => setNote(event.target.value)}
          className={`${FIELD} min-w-0 flex-1 px-3 select-text`}
        />
      </div>
      <label className={`${FIELD} mt-2 flex items-center gap-2 px-3 focus-within:ring-tint/30`}>
        <UserRound size={14} strokeWidth={1.8} className="shrink-0 text-muted" />
        <input
          aria-label="Client"
          placeholder={kind === "in" ? "Client (optional)" : "Client or shop (optional)"}
          list={names}
          autoComplete="off"
          value={client}
          maxLength={80}
          onChange={(event) => setClient(event.target.value)}
          className="h-full min-w-0 flex-1 bg-transparent outline-none select-text placeholder:text-faint"
        />
        <datalist id={names}>
          {clientsOf(others).map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      {wrong && <p role="alert" className={`mt-1.5 text-bad ${SMALL}`}>Type an amount above zero, such as 1500 or 49.50</p>}

      <div role="radiogroup" aria-label="Category" className="mt-2.5 flex flex-wrap gap-1.5">
        {CATEGORIES[kind].map((name) => {
          const Icon = ICONS[name] ?? CircleDashed;
          return (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={category === name}
              onClick={() => setCategory(name)}
              className="flex h-8 items-center gap-1.5 rounded-full px-2.5 whitespace-nowrap ring-1 ring-tint/[0.1] ring-inset transition-colors hover:bg-hover aria-checked:bg-ink aria-checked:font-medium aria-checked:text-on-ink aria-checked:ring-0"
            >
              <Icon size={14} strokeWidth={1.8} />
              {name}
            </button>
          );
        })}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={picking}
          aria-label={`Day: ${describeDay(day, today).text}`}
          onClick={() => setPicking(!picking)}
          className={`${FIELD} flex items-center gap-1.5 px-3 aria-expanded:ring-tint/40`}
        >
          <CalendarDays size={14} strokeWidth={1.8} className="text-muted" />
          {describeDay(day, today).text}
        </button>
        <button
          type="button"
          aria-pressed={monthly}
          onClick={() => setMonthly(!monthly)}
          className={`${FIELD} flex items-center gap-1.5 px-3 text-muted aria-pressed:font-medium aria-pressed:text-ink aria-pressed:ring-tint/40`}
        >
          <Repeat size={14} strokeWidth={1.8} />
          Every month
        </button>
        <span className="flex-1" />
        {entry && (
          <button type="button" onClick={onCancel} className="h-9 rounded-[9px] px-3 font-medium text-muted transition-colors hover:bg-hover hover:text-ink">
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={amount === null}
          className="h-9 rounded-[10px] bg-ink px-4 font-medium text-on-ink transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {entry ? "Save" : "Add"}
        </button>
      </div>
      {picking && (
        <Calendar
          chosen={day}
          today={today}
          marked={NOTHING}
          onChoose={(chosen) => {
            setDay(chosen);
            setPicking(false);
          }}
        />
      )}
    </form>
  );
}

type RowProps = { entry: MoneyEntry; today: string; value: string; active: boolean; onEdit: () => void; onDelete: () => void };

function Row({ entry, today, value, active, onEdit, onDelete }: RowProps) {
  const Icon = ICONS[entry.category] ?? CircleDashed;
  const name = entry.note || entry.client || entry.category;
  const about = [name !== entry.client && entry.client, name !== entry.category && entry.category].filter(Boolean).join(" · ");
  return (
    <li className={`group -mx-2 flex items-center rounded-[10px] transition-colors hover:bg-hover ${active ? "bg-hover" : ""}`}>
      <button type="button" aria-label={`Change ${name}, ${value}`} onClick={onEdit} className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-2 text-left">
        <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-tint/[0.07] text-muted">
          <Icon size={15} strokeWidth={1.8} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{name}</span>
          <span className={`flex items-center gap-1 text-muted ${SMALL}`}>
            <span className="truncate">
              {about && `${about} · `}
              {describeDay(entry.day, today).text}
            </span>
            {entry.monthly && <Repeat size={11} strokeWidth={2} aria-label="Every month" className="ml-0.5 shrink-0" />}
          </span>
        </span>
        <span className="font-medium tabular-nums">{entry.kind === "in" ? "+" : "−"}{value}</span>
      </button>
      <button type="button" aria-label={`Delete ${name}, ${value}`} onClick={onDelete} className="icon-button mx-1 hover:!text-bad">
        <Trash2 size={14} strokeWidth={1.8} />
      </button>
    </li>
  );
}
