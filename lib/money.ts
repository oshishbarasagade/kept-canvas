import { addMonth } from "./dates";
import type { MoneyElement, MoneyEntry, MoneyKind } from "./types";

/** Amounts are whole hundredths, such as cents or paise, so that sums are always exact. */
export const MAX_AMOUNT = 1e13;

export const CATEGORIES: Record<MoneyKind, readonly string[]> = {
  out: ["Food", "Home", "Bills", "Transport", "Shopping", "Health", "Education", "Fun", "Travel", "Other"],
  in: ["Salary", "Freelance", "Business", "Investments", "Gift", "Other"],
};

export const CURRENCIES = ["INR", "EUR", "USD", "GBP", "AED", "AUD", "BRL", "CAD", "CHF", "CNY", "JPY", "NPR", "PKR", "SGD", "ZAR"] as const;
const REGIONS: Record<string, string> = {
  IN: "INR", US: "USD", GB: "GBP", AE: "AED", AU: "AUD", BR: "BRL", CA: "CAD", CH: "CHF", CN: "CNY", JP: "JPY", NP: "NPR",
  PK: "PKR", SG: "SGD", ZA: "ZAR",
  ...Object.fromEntries("AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split(" ").map((region) => [region, "EUR"])),
};

/** The currency most likely used where the user is. Many people in India use English (US), so the clock counts first. */
export function guessCurrency(timeZone: string, language: string) {
  if (/^Asia\/(Kolkata|Calcutta)$/.test(timeZone)) return "INR";
  return REGIONS[new Intl.Locale(language).maximize().region ?? ""] ?? "USD";
}

export function formatMoney(amount: number, currency: string) {
  const digits = amount % 100 ? 2 : 0;
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : undefined, {
    style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(amount / 100);
}

/** Reads "1,500", "1.500", "1,00,000.50" and "12,5". Null if it is not an amount above zero. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[\s'’]/g, "");
  if (!/^\d*(?:[.,]\d+)*[.,]?$/.test(clean) || !/\d/.test(clean)) return null;
  // One or two digits at the end are the hundredths. Every other separator only groups.
  const [, whole = "", rest = ""] = /^(.*?)(?:[.,](\d{0,2}))?$/.exec(clean)!;
  const amount = Number(whole.replace(/[.,]/g, "") || 0) * 100 + Number(rest.padEnd(2, "0"));
  return amount > 0 && amount <= MAX_AMOUNT ? amount : null;
}

/** "2026-12" and the months around it. */
export const monthOf = (day: string) => day.slice(0, 7);
export function shiftMonth(month: string, by: number) {
  const [year, index] = month.split("-").map(Number) as [number, number];
  const all = year * 12 + index - 1 + by;
  return `${String(Math.floor(all / 12)).padStart(4, "0")}-${String((all % 12) + 1).padStart(2, "0")}`;
}
export const monthName = (month: string, style: "long" | "short" = "long") =>
  new Date(`${month}-15T12:00`).toLocaleDateString(undefined, style === "long" ? { month: "long", year: "numeric" } : { month: "short" });

/** What counts in a month, newest first. Entries that repeat get the day they fall on in it. */
export function entriesIn(entries: MoneyEntry[], month: string): MoneyEntry[] {
  return entries
    .flatMap((entry) => {
      if (entry.unpaid) return [];
      const first = monthOf(entry.day);
      if (!entry.monthly) return first === month ? [entry] : [];
      if (month < first || (entry.until && month > entry.until)) return [];
      return [month === first ? entry : { ...entry, day: addMonth(`${shiftMonth(month, -1)}-01`, Number(entry.day.slice(8))) }];
    })
    .reverse()
    .sort((a, b) => b.day.localeCompare(a.day));
}

export function totalsOf(entries: MoneyEntry[]) {
  const sum = (kind: MoneyKind) => entries.reduce((all, entry) => all + (entry.kind === kind ? entry.amount : 0), 0);
  const income = sum("in");
  const spent = sum("out");
  return { income, spent, left: income - spent };
}
export const monthTotals = (el: Pick<MoneyElement, "entries">, month: string) => totalsOf(entriesIn(el.entries, month));

/** What was spent on, the largest first. */
export function byCategory(entries: MoneyEntry[]): [category: string, amount: number][] {
  const sums = new Map<string, number>();
  for (const { kind, category, amount } of entries) if (kind === "out") sums.set(category, (sums.get(category) ?? 0) + amount);
  return [...sums].sort((a, b) => b[1] - a[1]);
}

type Ledger = Pick<MoneyElement, "entries" | "clients">;

/** The saved clients, then others that were only typed. */
export const clientsOf = ({ entries, clients = [] }: Ledger) => [...new Set([...clients, ...entries.flatMap((entry) => entry.client ?? [])])];

/** The client as it was written before, so that "asha" and "Asha" are one. */
export function sameClient(ledger: Ledger, name: string) {
  const clean = name.trim().replace(/\s+/g, " ");
  return clientsOf(ledger).find((other) => other.toLowerCase() === clean.toLowerCase()) ?? clean;
}

export const withClient = (ledger: Ledger, name: string) => ({ clients: [...new Set([...clientsOf(ledger), name])].filter(Boolean) });

export const renameClient = (ledger: Ledger, from: string, to: string) => ({
  clients: [...new Set(clientsOf(ledger).map((name) => (name === from ? to : name)))],
  entries: ledger.entries.map((entry) => (entry.client === from ? { ...entry, client: to } : entry)),
});

/** Forgets a client. What they paid stays. */
export const withoutClient = (ledger: Ledger, name: string) => ({
  clients: clientsOf(ledger).filter((other) => other !== name),
  entries: ledger.entries.map((entry) => {
    if (entry.client !== name) return entry;
    const { client: _, ...rest } = entry;
    return rest;
  }),
});

const monthsBetween = (from: string, to: string) => {
  const [a, b] = [from, to].map((month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5))) as [number, number];
  return b - a;
};

/** What clients still have to pay, the oldest first. */
export const unpaidOf = (entries: MoneyEntry[]) => entries.filter((entry) => entry.unpaid).sort((a, b) => a.day.localeCompare(b.day));

/** Money counts on the day it arrives. The day before that is kept, in case it was a mistake. */
export const withPaid = (entries: MoneyEntry[], ids: string[], today: string): MoneyEntry[] =>
  entries.map((entry) => {
    if (!entry.unpaid || !ids.includes(entry.id)) return entry;
    const { unpaid: _, ...rest } = entry;
    return { ...rest, day: today, billed: entry.day };
  });

export const withUnpaid = (entries: MoneyEntry[], id: string): MoneyEntry[] =>
  entries.map((entry) => {
    if (entry.id !== id || entry.monthly || entry.kind !== "in") return entry;
    const { billed, ...rest } = entry;
    return { ...rest, day: billed ?? entry.day, unpaid: true };
  });

/** What every client paid in a month, and in all months up to it, and still has to pay. */
export function byClient(ledger: Ledger, month: string): { client: string; paid: number; total: number; due: number }[] {
  return clientsOf(ledger)
    .map((client) => {
      let paid = 0;
      let total = 0;
      let due = 0;
      for (const entry of ledger.entries) {
        const first = monthOf(entry.day);
        if (entry.kind !== "in" || entry.client !== client) continue;
        if (entry.unpaid) due += entry.amount;
        if (entry.unpaid || first > month) continue;
        const last = !entry.monthly ? first : entry.until && entry.until < month ? entry.until : month;
        total += entry.amount * (monthsBetween(first, last) + 1);
        if (last === month) paid += entry.amount;
      }
      return { client, paid, total, due };
    })
    .sort((a, b) => b.due - a.due || b.paid - a.paid || b.total - a.total);
}

/** Takes an entry out. One that repeats ends before `month`, so that the months before keep their sums. */
export function withoutEntry(entries: MoneyEntry[], id: string, month: string): MoneyEntry[] {
  return entries.flatMap((entry) => {
    if (entry.id !== id) return [entry];
    return entry.monthly && monthOf(entry.day) < month ? [{ ...entry, until: shiftMonth(month, -1) }] : [];
  });
}

/** Changes an entry as it is in `month`. One that repeats keeps its old amount in the months before. */
export function withEntry(entries: MoneyEntry[], changed: MoneyEntry, month: string): MoneyEntry[] {
  const at = entries.findIndex((entry) => entry.id === changed.id);
  const old = entries[at];
  if (!old) return [...entries, changed];
  if (!old.monthly || monthOf(old.day) >= month) return entries.with(at, changed);
  return [...withoutEntry(entries, old.id, month), { ...changed, id: crypto.randomUUID() }];
}
