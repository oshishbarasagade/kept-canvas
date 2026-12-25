import {
  Briefcase, Bus, CalendarDays, ChartLine, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleDashed, Clock, Clapperboard, Gift, GraduationCap, HeartPulse,
  House, Laptop, type LucideIcon, Pencil, Plane, Plus, Receipt, Repeat, ShoppingBag, Store, Trash2, Utensils, X,
} from "lucide-react";
import { type FormEvent, type RefObject, useRef, useState } from "react";
import { changeMoney } from "@/lib/cards";
import { describeDay } from "@/lib/dates";
import {
  byCategory, byClient, CATEGORIES, clientsOf, CURRENCIES, entriesIn, formatMoney, monthName, monthOf, monthTotals, parseAmount, renameClient, sameClient, shiftMonth, totalsOf,
  unpaidOf, withClient, withEntry, withoutClient, withoutEntry, withPaid, withUnpaid,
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

/** What is being typed. With an `id` it changes that entry. */
type Draft = { id?: string; until?: string; kind: MoneyKind; text: string; category: string; client: string; note: string; day: string; monthly: boolean; billed?: string; /** Null as long as nobody chose: work for a client is usually paid later. */ paid: boolean | null };
const isPaid = ({ kind, client, monthly, paid }: Draft) => kind === "out" || monthly || (paid ?? !client);

/** The category used last for this, which is most likely the right one again. */
const usualCategory = (entries: MoneyEntry[], kind: MoneyKind, client: string) =>
  (entries.findLast((entry) => entry.kind === kind && client && entry.client === client) ?? entries.findLast((entry) => entry.kind === kind))?.category ??
  CATEGORIES[kind][0]!;

/** Income and expenses of a card, one month at a time. */
export function MoneyDialog({ id }: { id: string }) {
  const el = useStore((s) => s.elements[id]);
  const today = useStore((s) => s.today);
  const [month, setMonth] = useState(monthOf(today));
  const [title, setTitle] = useState(el?.type === "money" ? el.title : "");
  const all = el?.type === "money" ? el.entries : [];
  const dayIn = (name: string) => (name === monthOf(today) ? today : `${name}-01`);
  const blank = (kind: MoneyKind, client: string, name: string): Draft => ({
    kind, client, category: usualCategory(all, kind, client), text: "", note: "", day: dayIn(name), monthly: false, paid: null,
  });
  const [draft, setDraft] = useState(() => blank(all.at(-1)?.kind ?? "out", "", month));
  /** The name of a new client while it is typed. */
  const [naming, setNaming] = useState<string | null>(null);
  /** Only the entries of this client are listed. */
  const [only, setOnly] = useState<string | null>(null);
  /** Paid work of clients is put away until it is asked for. */
  const [showPaid, setShowPaid] = useState(false);
  const amountField = useRef<HTMLInputElement>(null);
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
  const mine = (entry: MoneyEntry) => !only || entry.client === only;
  const waiting = unpaidOf(el.entries).filter(mine);
  const listed = entries.filter(mine);
  const isDone = (entry: MoneyEntry) => entry.kind === "in" && !!entry.client;
  const done = listed.filter(isDone);
  const others = listed.filter((entry) => !isDone(entry));
  const due = totalsOf(unpaidOf(el.entries)).income;
  const currencies: string[] = CURRENCIES.includes(el.currency as never) ? [...CURRENCIES] : [el.currency, ...CURRENCIES];

  const go = (to: string) => {
    setMonth(to);
    setDraft(draft.id ? blank(draft.kind, draft.client, to) : { ...draft, day: dayIn(to) });
  };
  /** Ready to add what this client paid. */
  const openClient = (client: string) => {
    if (only === client) return setOnly(null);
    setOnly(client);
    setDraft({ ...blank("in", client, month), ...(!draft.id && { text: draft.text, note: draft.note }) });
    amountField.current?.focus();
  };
  const saveClient = () => {
    const name = sameClient(el, naming ?? "");
    setNaming(null);
    if (!name) return;
    changeMoney(id, withClient(el, name));
    setDraft({ ...draft, client: name });
    amountField.current?.focus();
  };

  function save(amount: number) {
    if (el?.type !== "money") return;
    // A name that was typed but not saved yet counts too.
    const client = sameClient(el, naming?.trim() || draft.client);
    const { kind, category, day, monthly, until, billed } = draft;
    const paid = isPaid({ ...draft, client });
    const entry: MoneyEntry = {
      id: draft.id ?? crypto.randomUUID(), kind, amount, category, note: draft.note.trim(), day,
      ...(client && { client }), ...(!paid && { unpaid: true as const }), ...(paid && billed && { billed }), ...(monthly && { monthly }), ...(monthly && until && { until }),
    };
    changeMoney(id, { ...withClient(el, client), entries: withEntry(el.entries, entry, month) });
    // The next one is often for the same client.
    const shown = paid ? monthOf(day) : month;
    setMonth(shown);
    setNaming(null);
    setDraft({ ...blank(kind, client, shown), category, paid: draft.id ? null : draft.paid });
    if (only && only !== client) setOnly(null);
    amountField.current?.focus();
  }

  const markPaid = (ids: string[]) => {
    changeMoney(id, { entries: withPaid(el.entries, ids, today) });
    if (draft.id && ids.includes(draft.id)) setDraft(blank(draft.kind, draft.client, month));
  };
  const row = (entry: MoneyEntry) => (
    <Row
      key={entry.id}
      entry={entry}
      today={today}
      value={money(entry.amount)}
      active={entry.id === draft.id}
      plain={!!only}
      onPaid={
        entry.unpaid ? () => markPaid([entry.id]) : isDone(entry) && !entry.monthly ? () => changeMoney(id, { entries: withUnpaid(el.entries, entry.id) }) : undefined
      }
      onEdit={() => {
        const { amount, client = "", monthly, unpaid, ...rest } = entry;
        setNaming(null);
        setDraft({ ...rest, client, monthly: !!monthly, paid: !unpaid, text: String(amount / 100) });
        amountField.current?.focus();
      }}
      onDelete={() => {
        changeMoney(id, { entries: withoutEntry(el.entries, entry.id, month) });
        if (draft.id === entry.id) setDraft(blank(draft.kind, draft.client, month));
      }}
    />
  );

  return (
    <Dialog label="Money" onClose={close} className="m-auto w-[860px] overflow-hidden">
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
              {due > 0 && <Total label="To be paid" bar="bg-wait" value={money(due)} wide />}
            </div>

            <Clients el={el} month={month} chosen={only} money={money} onChoose={openClient} onNew={() => setNaming("")} />
            <Months el={el} month={month} money={money} onChoose={go} />
            <Spending entries={entries} spent={spent} money={money} />
          </div>

          <div className="min-w-0 flex-1 bg-well p-5">
            <EntryForm
              draft={draft}
              field={amountField}
              currency={el.currency}
              clients={clientsOf(el)}
              today={today}
              naming={naming}
              onNaming={setNaming}
              onSaveClient={saveClient}
              onChange={(change) => setDraft({ ...draft, ...change })}
              onKind={(kind) => setDraft({ ...draft, kind, category: usualCategory(el.entries, kind, draft.client) })}
              onSave={save}
              onCancel={() => setDraft(blank(draft.kind, draft.client, month))}
            />
            {only && (
              <ClientBar
                key={only}
                name={only}
                entries={el.entries.filter((entry) => entry.client === only).length}
                onRename={(name) => {
                  const to = sameClient(withoutClient(el, only), name) || only;
                  changeMoney(id, renameClient(el, only, to));
                  setOnly(to);
                  if (draft.client === only) setDraft({ ...draft, client: to });
                }}
                onRemove={() => {
                  changeMoney(id, withoutClient(el, only));
                  setOnly(null);
                  if (draft.client === only) setDraft({ ...draft, client: "" });
                }}
                onAll={() => setOnly(null)}
              />
            )}
            {waiting.length > 0 && (
              <section aria-label="To be paid" className={only ? "mt-2" : "mt-6"}>
                <div className="flex h-8 items-center gap-1.5">
                  <span className="size-2 rounded-full bg-wait" />
                  <h3 className={`flex-1 font-medium ${SMALL}`}>To be paid · {money(totalsOf(waiting).income)}</h3>
                  {only && waiting.length > 1 && (
                    <button type="button" onClick={() => markPaid(waiting.map((entry) => entry.id))} className={`flex h-7 items-center gap-1 rounded-[8px] px-2 font-medium transition-colors hover:bg-hover ${SMALL}`}>
                      <CheckCheck size={13} strokeWidth={2} className="text-good" />
                      All paid
                    </button>
                  )}
                </div>
                <ul>{waiting.map(row)}</ul>
              </section>
            )}
            {(others.length > 0 || !waiting.length) && <h3 className={`mt-5 mb-1 font-medium text-muted ${SMALL}`}>{monthName(month)}</h3>}
            {!listed.length && !waiting.length && (
              <p className="py-2 leading-5 text-muted">
                {only ? `Nothing from ${only} in ${monthName(month)}. Type an amount above to add something.` : "Nothing yet. Add your first income or expense above."}
              </p>
            )}
            <ul>{others.map(row)}</ul>
            {done.length > 0 && (
              <section aria-label="Paid" className="mt-3">
                <button
                  type="button"
                  aria-expanded={showPaid}
                  onClick={() => setShowPaid(!showPaid)}
                  className={`group -mx-2 flex h-9 w-[calc(100%+16px)] items-center gap-1.5 rounded-[10px] px-2 text-muted transition-colors hover:bg-hover hover:text-ink ${SMALL}`}
                >
                  <CircleCheck size={13} strokeWidth={2} className="text-good" />
                  <span className="flex-1 text-left font-medium">Paid by clients in {monthName(month)} · {done.length} · {money(totalsOf(done).income)}</span>
                  <ChevronDown size={14} strokeWidth={1.8} className="transition-transform group-aria-expanded:rotate-180" />
                </button>
                {showPaid && <ul>{done.map(row)}</ul>}
              </section>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

const Total = ({ label, bar, value, wide }: { label: string; bar: string; value: string; wide?: boolean }) => (
  <div className={`min-w-0 rounded-[12px] bg-well px-3 py-2.5 ${wide ? "col-span-2" : ""}`}>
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

const HUES = ["#5b8def", "#d9803f", "#3fa77a", "#b46fd6", "#d65f86", "#3a9fb5", "#a58a36"];

/** The first letters of a name. Its colour is always the same. */
function Avatar({ name, small }: { name: string; small?: boolean }) {
  const letters = name.split(/\s+/).slice(0, 2).map((word) => [...word][0]).join("").toUpperCase();
  const hue = HUES[[...name.toLowerCase()].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 9973, 7) % HUES.length];
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-semibold ${small ? "size-5 text-[9px]" : "size-8 text-[11.5px]"}`}
      style={{ background: `color-mix(in srgb, ${hue} 32%, transparent)` }}
    >
      {letters}
    </span>
  );
}

type ClientsProps = {
  el: MoneyElement; month: string; chosen: string | null; money: (amount: number) => string; onChoose: (client: string) => void; onNew: () => void;
};

/** Everyone who is saved, with what they paid. A click shows one of them. */
function Clients({ el, month, chosen, money, onChoose, onNew }: ClientsProps) {
  const list = byClient(el, month);
  const most = Math.max(...list.map((client) => client.paid), 1);
  return (
    <section aria-label="Clients" className="mt-5">
      <div className="mb-1 flex items-center">
        <h3 className={`flex-1 font-medium text-muted ${SMALL}`}>Clients</h3>
        <button type="button" onClick={onNew} className={`-mr-2 flex h-7 items-center gap-1 rounded-[8px] px-2 text-muted transition-colors hover:bg-hover hover:text-ink ${SMALL}`}>
          <Plus size={13} strokeWidth={2} />
          New
        </button>
      </div>
      {!list.length && <p className="leading-5 text-muted">Save the people you work for. Then one tap is enough to add what they paid.</p>}
      <ul className="-mx-2">
        {list.map(({ client, paid, total, due }) => (
          <li key={client}>
            <button
              type="button"
              aria-pressed={client === chosen}
              onClick={() => onChoose(client)}
              className="flex w-full items-center gap-3 rounded-[10px] px-2 py-2 text-left transition-colors hover:bg-hover aria-pressed:bg-hover"
            >
              <Avatar name={client} />
              <span className="min-w-0 flex-1">
                <span className="flex gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium" title={client}>{client}</span>
                  <span className={`font-medium tabular-nums ${paid ? "" : "text-muted"}`}>{money(paid)}</span>
                </span>
                <span className="mt-1.5 block h-1 rounded-full bg-tint/[0.08]">
                  {paid > 0 && <span className="block h-full rounded-full bg-money-in" style={{ width: `max(4px, ${(paid / most) * 100}%)` }} />}
                </span>
                {(due > 0 || total !== paid) && (
                  <span className={`mt-1 block text-muted ${SMALL}`}>
                    {due > 0 && <span className="font-medium text-ink"><i className="mr-1.5 inline-block size-1.5 rounded-full bg-wait align-middle" />{money(due)} to be paid</span>}
                    {due > 0 && total !== paid && " · "}
                    {total !== paid && `${money(total)} in total so far`}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type BarProps = { name: string; entries: number; onRename: (name: string) => void; onRemove: () => void; onAll: () => void };

/** Above the entries of one client. */
function ClientBar({ name, entries, onRename, onRemove, onAll }: BarProps) {
  const [text, setText] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <div role="group" aria-label={`Remove ${name}`} className="mt-5 mb-1 rounded-[12px] bg-well p-3">
        <p className="leading-5">
          Remove {name}?{entries > 0 && " The entries and amounts stay, only without this name."}
        </p>
        <div className="mt-2 flex gap-2">
          <button type="button" autoFocus onClick={() => setAsking(false)} className="h-8 rounded-[9px] px-3 font-medium text-muted transition-colors hover:bg-hover hover:text-ink">Keep</button>
          <button type="button" onClick={onRemove} className="h-8 rounded-[9px] px-3 font-medium text-bad transition-colors hover:bg-hover">Remove</button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-5 mb-1 flex h-9 items-center gap-2">
      <Avatar name={name} small />
      {text === null ? (
        <h3 className="min-w-0 truncate font-medium">{name}</h3>
      ) : (
        <NameField label="New name" value={text} onChange={setText} onDone={() => (text.trim() ? onRename(text) : undefined, setText(null))} onCancel={() => setText(null)} />
      )}
      {text === null && (
        <>
          <button type="button" aria-label={`Rename ${name}`} onClick={() => setText(name)} className="icon-button"><Pencil size={13} strokeWidth={1.8} /></button>
          <button type="button" aria-label={`Remove client ${name}`} onClick={() => setAsking(true)} className="icon-button hover:!text-bad"><Trash2 size={13} strokeWidth={1.8} /></button>
          <span className="flex-1" />
          <button type="button" onClick={onAll} className={`h-8 shrink-0 rounded-[9px] px-2.5 text-muted transition-colors hover:bg-hover hover:text-ink ${SMALL}`}>Show all</button>
        </>
      )}
    </div>
  );
}

type NameProps = { label: string; value: string; onChange: (value: string) => void; onDone: () => void; onCancel: () => void };

/** A name that Enter saves and Escape leaves, without touching the form or the window around it. */
const NameField = ({ label, value, onChange, onDone, onCancel }: NameProps) => (
  <span className="flex min-w-0 flex-1 gap-1.5">
    <input
      autoFocus
      aria-label={label}
      placeholder="Client name"
      autoComplete="off"
      value={value}
      maxLength={80}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Enter") onDone();
        else onCancel();
      }}
      className={`${FIELD} min-w-0 flex-1 px-3 select-text`}
    />
    <button type="button" disabled={!value.trim()} onClick={onDone} className="h-9 rounded-[9px] bg-ink px-3 font-medium text-on-ink disabled:opacity-40">Save client</button>
    <button type="button" aria-label="Cancel name" onClick={onCancel} className="icon-button self-center"><X size={14} strokeWidth={1.8} /></button>
  </span>
);

type FormProps = {
  draft: Draft;
  field: RefObject<HTMLInputElement | null>;
  currency: string;
  clients: string[];
  today: string;
  naming: string | null;
  onNaming: (name: string | null) => void;
  onSaveClient: () => void;
  onChange: (change: Partial<Draft>) => void;
  onKind: (kind: MoneyKind) => void;
  onSave: (amount: number) => void;
  onCancel: () => void;
};

const CHIP =
  "flex h-8 max-w-full items-center gap-1.5 rounded-full px-2.5 whitespace-nowrap ring-1 ring-tint/[0.1] ring-inset transition-colors hover:bg-hover aria-checked:bg-ink aria-checked:font-medium aria-checked:text-on-ink aria-checked:ring-0";

function EntryForm({ draft, field, currency, clients, today, naming, onNaming, onSaveClient, onChange, onKind, onSave, onCancel }: FormProps) {
  const { kind, text, category, client, note, day, monthly } = draft;
  const paid = isPaid(draft);
  const [picking, setPicking] = useState(false);
  const amount = parseAmount(text);
  const wrong = text.trim() !== "" && amount === null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (amount === null) return field.current?.focus();
    setPicking(false);
    onSave(amount);
  }

  return (
    <form onSubmit={submit} aria-label={draft.id ? "Change entry" : "New entry"}>
      <div role="radiogroup" aria-label="Kind" className="grid grid-cols-2 rounded-[11px] bg-well p-[3px]">
        {(["in", "out"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={kind === value}
            onClick={() => kind !== value && onKind(value)}
            className="flex h-8 items-center justify-center gap-2 rounded-[8px] text-muted transition-colors hover:text-ink aria-checked:bg-chosen aria-checked:font-medium aria-checked:text-ink aria-checked:shadow-chosen"
          >
            <span className={`size-2 rounded-full ${KINDS[value].bar}`} />
            {KINDS[value].label}
          </button>
        ))}
      </div>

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
        onChange={(event) => onChange({ text: event.target.value })}
        className="mt-2.5 h-14 w-full rounded-[11px] bg-well px-3.5 text-[calc(24px*var(--text))] font-bold tracking-[-0.02em] ring-1 ring-tint/[0.09] transition-shadow outline-none ring-inset select-text placeholder:text-faint focus:ring-tint/30 aria-invalid:ring-bad"
      />
      {wrong && <p role="alert" className={`mt-1.5 text-bad ${SMALL}`}>Type an amount above zero, such as 1500 or 49.50</p>}
      <input
        aria-label="Note"
        placeholder="What for? (optional)"
        value={note}
        maxLength={200}
        onChange={(event) => onChange({ note: event.target.value })}
        className={`${FIELD} mt-2 w-full px-3.5 select-text`}
      />

      <h3 className={`mt-4 mb-1.5 font-medium text-muted ${SMALL}`}>Client</h3>
      <div className="flex flex-wrap gap-1.5">
        <div role="radiogroup" aria-label="Client" className="contents">
          {clients.map((name) => (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={client === name}
              // A second press takes it away again.
              onClick={() => onChange(client === name ? { client: "" } : { client: name })}
              className={`${CHIP} pl-1.5`}
            >
              <Avatar name={name} small />
              <span className="truncate">{name}</span>
            </button>
          ))}
        </div>
        {naming === null ? (
          <button type="button" onClick={() => onNaming("")} className={`${CHIP} text-muted hover:text-ink`}>
            <Plus size={14} strokeWidth={1.8} />
            New client
          </button>
        ) : (
          <span className="flex w-full">
            <NameField label="Client name" value={naming} onChange={onNaming} onDone={onSaveClient} onCancel={() => onNaming(null)} />
          </span>
        )}
      </div>

      <h3 className={`mt-4 mb-1.5 font-medium text-muted ${SMALL}`}>Category</h3>
      <div role="radiogroup" aria-label="Category" className="flex flex-wrap gap-1.5">
        {CATEGORIES[kind].map((name) => {
          const Icon = ICONS[name] ?? CircleDashed;
          return (
            <button key={name} type="button" role="radio" aria-checked={category === name} onClick={() => onChange({ category: name })} className={CHIP}>
              <Icon size={14} strokeWidth={1.8} />
              {name}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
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
          onClick={() => onChange({ monthly: !monthly })}
          className={`${FIELD} flex items-center gap-1.5 px-3 text-muted aria-pressed:font-medium aria-pressed:text-ink aria-pressed:ring-tint/40`}
        >
          <Repeat size={14} strokeWidth={1.8} />
          Every month
        </button>
        {kind === "in" && !monthly && (
          <button
            type="button"
            role="switch"
            aria-checked={paid}
            aria-label="Paid"
            onClick={() => onChange({ paid: !paid })}
            className={`${FIELD} flex items-center gap-1.5 px-3`}
          >
            {paid ? <CircleCheck size={14} strokeWidth={2} className="text-good" /> : <Clock size={14} strokeWidth={1.8} className="text-wait" />}
            {paid ? "Paid" : "Not paid yet"}
          </button>
        )}
        <span className="flex-1" />
        {draft.id && (
          <button type="button" onClick={onCancel} className="h-9 rounded-[9px] px-3 font-medium text-muted transition-colors hover:bg-hover hover:text-ink">
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={amount === null}
          className="h-9 rounded-[10px] bg-ink px-4 font-medium text-on-ink transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {draft.id ? "Save" : "Add"}
        </button>
      </div>
      {picking && (
        <Calendar
          chosen={day}
          today={today}
          marked={NOTHING}
          onChoose={(chosen) => {
            onChange({ day: chosen });
            setPicking(false);
          }}
        />
      )}
    </form>
  );
}

type RowProps = { entry: MoneyEntry; today: string; value: string; active: boolean; plain: boolean; onPaid: (() => void) | undefined; onEdit: () => void; onDelete: () => void };

function Row({ entry, today, value, active, plain, onPaid, onEdit, onDelete }: RowProps) {
  const Icon = ICONS[entry.category] ?? CircleDashed;
  const name = entry.note || (!plain && entry.client) || entry.category;
  const about = [!plain && name !== entry.client && entry.client, name !== entry.category && entry.category].filter(Boolean).join(" · ");
  return (
    <li className={`group -mx-2 flex items-center rounded-[10px] transition-colors hover:bg-hover ${active ? "bg-hover" : ""}`}>
      <button type="button" aria-label={`Change ${name}, ${value}`} onClick={onEdit} className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-2 text-left">
        {entry.client && !plain ? <Avatar name={entry.client} /> : (
          <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-tint/[0.07] text-muted">
            <Icon size={15} strokeWidth={1.8} />
          </span>
        )}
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
        <span className="font-medium tabular-nums">{entry.unpaid ? "" : entry.kind === "in" ? "+" : "−"}{value}</span>
      </button>
      {onPaid && (
        <button
          type="button"
          aria-label={`${entry.unpaid ? "Paid" : "Not paid"}: ${name}, ${value}`}
          onClick={onPaid}
          className={`ml-2.5 flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 ring-1 ring-tint/[0.12] transition-colors ring-inset hover:bg-hover ${SMALL} ${entry.unpaid ? "font-medium" : "text-muted hover:text-ink"}`}
        >
          {entry.unpaid && <Check size={12} strokeWidth={2.4} className="text-good" />}
          {entry.unpaid ? "Paid" : "Not paid"}
        </button>
      )}
      <button type="button" aria-label={`Delete ${name}, ${value}`} onClick={onDelete} className="icon-button mx-1 hover:!text-bad">
        <Trash2 size={14} strokeWidth={1.8} />
      </button>
    </li>
  );
}
