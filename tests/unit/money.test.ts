import { describe, expect, it } from "vitest";
import { parseElement } from "@/lib/backup";
import { byCategory, byClient, clientsOf, entriesIn, formatMoney, guessCurrency, monthTotals, parseAmount, renameClient, sameClient, shiftMonth, unpaidOf, withClient, withEntry, withoutClient, withoutEntry, withPaid, withUnpaid } from "@/lib/money";
import type { MoneyElement, MoneyEntry } from "@/lib/types";
import { describeMoney } from "../../mcp/describe";

const entry = (change: Partial<MoneyEntry>): MoneyEntry =>
  ({ id: "a", kind: "out", amount: 100, category: "Food", note: "", day: "2026-12-10", ...change });

const card = { id: "m", canvasId: "c", type: "money", x: 0, y: 0, width: 280, height: 190, z: 1, title: "Home", currency: "INR", clients: ["Asha", "Studio"], entries: [entry({ monthly: true, until: "2027-02", client: "Asha" })] };

describe("amounts", () => {
  it("reads what people type", () => {
    const amounts = { "1500": 150000, "1,500": 150000, "1.500": 150000, "1,00,000.50": 10000050, "1.234,5": 123450, "12,50": 1250, "0.05": 5, ".5": 50, "20.": 2000, "1 000": 100000 };
    for (const [text, amount] of Object.entries(amounts)) expect(parseAmount(text), text).toBe(amount);
    for (const text of ["", "0", "-5", "abc", "5€", ".", "1e5", "99999999999999999"]) expect(parseAmount(text), text).toBeNull();
  });

  it("shows them the way the currency is written", () => {
    expect(formatMoney(10000000, "INR")).toBe("₹1,00,000");
    expect(formatMoney(4950, "INR")).toBe("₹49.50");
    expect(guessCurrency("Asia/Kolkata", "en-US")).toBe("INR");
    expect(guessCurrency("Europe/Berlin", "de")).toBe("EUR");
    expect(guessCurrency("America/New_York", "en-US")).toBe("USD");
  });
});

describe("months", () => {
  const rent = entry({ id: "rent", amount: 1000, category: "Home", day: "2026-10-31", monthly: true });

  it("goes over the new year", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-12", -24)).toBe("2024-12");
  });

  it("repeats entries, also in months that are too short", () => {
    const days = (month: string) => entriesIn([rent], month).map((e) => e.day);
    expect(["2026-09", "2026-10", "2026-11", "2027-01", "2027-02"].flatMap(days)).toEqual(["2026-10-31", "2026-11-30", "2027-01-31", "2027-02-28"]);
  });

  it("adds up a month", () => {
    const entries = [rent, entry({}), entry({ id: "b", amount: 50 }), entry({ id: "c", kind: "in", amount: 5000, category: "Salary" }), entry({ id: "d", day: "2026-11-02" })];
    expect(monthTotals({ entries }, "2026-12")).toEqual({ income: 5000, spent: 1150, left: 3850 });
    expect(byCategory(entriesIn(entries, "2026-12"))).toEqual([["Home", 1000], ["Food", 150]]);
  });

  it("adds up what clients paid", () => {
    const paid = (change: Partial<MoneyEntry>) => entry({ kind: "in", client: "Asha", ...change });
    const entries = [
      paid({ amount: 100, day: "2026-11-05" }), paid({ amount: 300 }), paid({ amount: 9, day: "2027-01-01" }), paid({ kind: "out", amount: 5 }),
      paid({ client: "Nawab", amount: 1000, day: "2026-10-31", monthly: true }),
      paid({ client: "Old", amount: 20, day: "2025-12-01", monthly: true, until: "2026-02" }),
      entry({ kind: "in", amount: 77 }),
    ];
    expect(byClient({ entries, clients: ["New one"] }, "2026-12")).toEqual([
      { client: "Nawab", paid: 1000, total: 3000, due: 0 }, { client: "Asha", paid: 300, total: 400, due: 0 }, { client: "Old", paid: 0, total: 60, due: 0 }, { client: "New one", paid: 0, total: 0, due: 0 },
    ]);
    expect(sameClient({ entries }, "  asha ")).toBe("Asha");
    expect(sameClient({ entries }, "New  Client")).toBe("New Client");
  });

  it("counts money when it arrives", () => {
    const work = entry({ kind: "in", client: "Asha", unpaid: true, day: "2026-11-20" });
    expect(["2026-11", "2026-12"].map((month) => monthTotals({ entries: [work] }, month).income)).toEqual([0, 0]);
    expect(byClient({ entries: [work] }, "2026-12")).toEqual([{ client: "Asha", paid: 0, total: 0, due: 100 }]);
    const paid = withPaid([work], ["a"], "2026-12-25");
    expect(unpaidOf(paid)).toEqual([]);
    expect(["2026-11", "2026-12"].map((month) => monthTotals({ entries: paid }, month).income)).toEqual([0, 100]);
    expect(withUnpaid(paid, "a")).toEqual([work]);
    expect(describeMoney({ ...card, entries: [work] } as MoneyElement, "2026-12")).toContain("not paid yet, not part of the sums below: ₹1");
    expect(parseElement({ ...card, entries: [work, paid[0]] }, () => undefined)).toMatchObject({ entries: [work, paid[0]] });
  });

  it("saves, renames and forgets clients", () => {
    const ledger = { entries: [entry({ client: "Asha" }), entry({ id: "b", client: "Nawab" })], clients: ["Nawab", "Studio"] };
    expect(clientsOf(ledger)).toEqual(["Nawab", "Studio", "Asha"]);
    expect(withClient(ledger, "")).toEqual({ clients: ["Nawab", "Studio", "Asha"] });
    // Two names become one.
    const merged = renameClient(ledger, "Asha", "Nawab");
    expect(merged.clients).toEqual(["Nawab", "Studio"]);
    expect(merged.entries.map((e) => e.client)).toEqual(["Nawab", "Nawab"]);
    const less = withoutClient(ledger, "Asha");
    expect(less.clients).toEqual(["Nawab", "Studio"]);
    expect(less.entries[0]).toEqual(entry({}));
  });

  it("keeps the past when a repeating entry changes or ends", () => {
    const sums = (entries: MoneyEntry[]) => ["2026-11", "2026-12", "2027-01"].map((month) => monthTotals({ entries }, month).spent);
    expect(sums(withoutEntry([rent], "rent", "2026-12"))).toEqual([1000, 0, 0]);
    expect(withoutEntry([rent], "rent", "2026-10")).toEqual([]);
    const shown = entriesIn([rent], "2026-12")[0]!;
    expect(sums(withEntry([rent], { ...shown, amount: 1200 }, "2026-12"))).toEqual([1000, 1200, 1200]);
    expect(withEntry([entry({})], entry({ amount: 7 }), "2026-12")).toEqual([entry({ amount: 7 })]);
  });
});

describe("a saved money card", () => {
  const read = (raw: object) => parseElement(raw, () => undefined);

  it("is read back, and refused when it is broken", () => {
    expect(read(card)).toEqual(card);
    expect(read({ ...card, currency: "<b>" })).toMatchObject({ currency: "USD" });
    for (const change of [{ amount: -5 }, { amount: 0.5 }, { day: "soon" }, { kind: "x" }]) {
      expect(() => read({ ...card, entries: [{ ...entry({}), ...change }] })).toThrow();
    }
  });

  it("is described for Claude", () => {
    const text = describeMoney(card as MoneyElement, "2027-03");
    expect(text).toContain("2027-02: income ₹0, expenses ₹1, left -₹1. Spent on: Food ₹1");
    expect(text).not.toContain("2027-03:");
  });
});
