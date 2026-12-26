import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseElement } from "@/lib/backup";
import {
  addMinutes, formatSpan, isBusy, minutesOf, ofHours, rangeOf, standingOf, stepOf, streakOf, sumOf, targetOf, totalsOn, withBusy, withHabit, withLight, withMinutes, withNote, withoutHabit,
} from "@/lib/plan";
import { partsOf, setRun, useRun, withRun } from "@/lib/plan-run";
import type { MoneyElement, PlanElement, PlanGoal, PlanHabit } from "@/lib/types";
import { describePlan } from "@/mcp/describe";

const habit = (change: Partial<PlanHabit> = {}): PlanHabit => ({ id: "read", name: "Reading", icon: "book", hue: 0, full: 120, busy: 60, since: "2027-01-01", ...change });
const plan = (change: Partial<PlanElement> = {}): PlanElement => ({
  id: "p", canvasId: "c", type: "plan", x: 0, y: 0, width: 340, height: 300, z: 1, title: "Year", habits: [habit()], goals: [], days: {}, ...change,
});
const goal = (change: Partial<PlanGoal>): PlanGoal => ({ id: "g", name: "Goal", kind: "number", target: 100, value: 0, start: 0, since: "2027-01-01", until: "2027-12-31", ...change });

describe("habits", () => {
  it("asks for less on a busy day", () => {
    const el = withBusy(withMinutes(plan(), "read", "2027-01-05", 60), "2027-01-05", true);
    expect(totalsOn(el, "2027-01-05")).toEqual({ done: 60, plan: 60, share: 1 });
    expect(totalsOn(withBusy(el, "2027-01-05", false), "2027-01-05").share).toBe(0.5);
    // A day like any other takes no room.
    expect(withMinutes(withBusy(el, "2027-01-05", false), "read", "2027-01-05", 0).days).toEqual({});
  });

  it("does not let one habit stand in for another", () => {
    const el = withMinutes(plan({ habits: [habit(), habit({ id: "gym" })] }), "read", "2027-01-05", 480);
    expect(totalsOn(el, "2027-01-05")).toEqual({ done: 480, plan: 240, share: 0.5 });
  });

  it("counts days in a row, with an open today", () => {
    let el = plan();
    for (const day of ["2027-01-02", "2027-01-03", "2027-01-04"]) el = withMinutes(el, "read", day, 120);
    expect(streakOf(el, "2027-01-05")).toBe(3);
    expect(streakOf(withMinutes(el, "read", "2027-01-05", 120), "2027-01-05")).toBe(4);
    expect(streakOf(el, "2027-01-06")).toBe(0);
    // Without hours on busy days, such a day neither counts nor breaks anything.
    const rest = withBusy(withHabit(el, "read", { busy: 0 }, "2027-01-01"), "2027-01-05", true);
    expect(streakOf(rest, "2027-01-06")).toBe(3);
  });

  it("keeps the past when hours or busy weekdays change", () => {
    const el = withHabit(plan(), "read", { full: 180 }, "2027-01-10");
    expect(targetOf(el, el.habits[0]!, "2027-01-09")).toBe(120);
    expect(targetOf(el, el.habits[0]!, "2027-01-10")).toBe(180);
    expect(withHabit(el, "read", { full: 240 }, "2027-01-10").habits[0]!.was).toHaveLength(1);
    // The 3rd and the 10th are Sundays.
    const light = withLight(plan(), [0], "2027-01-05");
    expect(["2027-01-03", "2027-01-10"].map((day) => isBusy(light, day))).toEqual([false, true]);
  });

  it("takes a habit out without losing what was done", () => {
    const used = withoutHabit(withMinutes(plan(), "read", "2027-01-02", 60), "read", "2027-01-05");
    expect(used.habits[0]).toMatchObject({ ended: "2027-01-05" });
    expect(minutesOf(used, used.habits[0]!, "2027-01-02")).toBe(60);
    expect(totalsOn(used, "2027-01-05").plan).toBe(0);
    expect(withoutHabit(withNote(plan(), "read", "2027-01-05", "x"), "read", "2027-01-05")).toMatchObject({ habits: [], days: {} });
  });

  it("adds up a period until today", () => {
    expect(rangeOf("week", "2027-01-06", 1)).toEqual(["2027-01-04", "2027-01-10"]);
    expect(rangeOf("month", "2027-02-06", 1)).toEqual(["2027-02-01", "2027-02-28"]);
    const el = withMinutes(plan(), "read", "2027-01-01", 120);
    expect(sumOf(el, ["2027-01-01", "2027-01-02", "2027-01-03"], "2027-01-02")).toEqual({ done: 120, plan: 240, finished: 1, counted: 2 });
    expect([ofHours(390, 660).join(" "), formatSpan(90), stepOf(13), stepOf(50_000)]).toEqual(["6.5 of 11 h", "1 h 30 min", 1, 500]);
  });
});

describe("goals", () => {
  it("knows where they should be today", () => {
    expect(standingOf(plan(), goal({ value: 60 }), "2027-07-02")).toMatchObject({ share: 0.6, state: "ahead" });
    expect(standingOf(plan(), goal({ value: 40 }), "2027-07-02").state).toBe("behind");
    // Losing weight counts down.
    expect(standingOf(plan(), goal({ start: 90, target: 80, value: 82 }), "2027-07-02")).toMatchObject({ share: 0.8, state: "ahead" });
    expect(standingOf(plan(), goal({ start: 90, target: 80, value: 79 }), "2027-07-02").state).toBe("done");
    expect(standingOf(plan(), goal({ kind: "once", target: 1 }), "2028-01-01").state).toBe("behind");
  });

  it("follows the hours of a habit and the income of a card", () => {
    const el = addMinutes(addMinutes(plan(), "read", "2027-01-05", 90), "read", "2027-01-05", 30);
    expect(standingOf(el, goal({ kind: "hours", habit: "read", target: 200 }), "2027-01-06").value).toBe(2);
    const entry = (id: string, amount: number, more: object) => ({ id, kind: "in" as const, amount, category: "Freelance", note: "", day: "2027-01-05", ...more });
    const card = { id: "m", entries: [entry("a", 500, { client: "Asha" }), entry("b", 300, {}), entry("c", 900, { client: "Asha", unpaid: true })] } as unknown as MoneyElement;
    expect(standingOf(el, goal({ kind: "money", card: "m", target: 1000 }), "2027-01-20", [card]).value).toBe(800);
    expect(standingOf(el, goal({ kind: "money", card: "m", clients: ["Asha"], target: 1000 }), "2027-01-20", [card])).toMatchObject({ value: 500, state: "behind" });
    expect(standingOf(el, goal({ kind: "money", card: "m", target: 1000 }), "2027-02-01", [card]).value).toBe(0);
  });
});

describe("the clock", () => {
  const at = (time: string) => new Date(time).getTime();

  it("gives each day its part and adds whole minutes", () => {
    const run = { since: at("2027-01-05T23:30"), parts: { "2027-01-05": 60_000 } };
    expect(partsOf(run, at("2027-01-06T00:45"))).toEqual({ "2027-01-05": 31 * 60_000, "2027-01-06": 45 * 60_000 });
    const el = withRun(plan(), { ...run, plan: "p", canvas: "c", habit: "read", name: "", hue: 0, target: 0, before: 0, said: [] }, at("2027-01-06T00:45:50"));
    expect(["2027-01-05", "2027-01-06"].map((day) => minutesOf(el, el.habits[0]!, day))).toEqual([31, 45]);
  });

  describe("with messages", () => {
    beforeEach(() => vi.useFakeTimers({ now: at("2027-01-05T10:00") }));
    afterEach(() => vi.useRealTimers());

    it("stops at nothing when it is paused", () => {
      setRun({ plan: "p", canvas: "c", habit: "read", name: "Reading", hue: 0, target: 120, before: 0, since: null, parts: { "2027-01-05": 60_000 }, said: [] });
      vi.setSystemTime(at("2027-01-05T18:00"));
      const { run } = useRun.getState();
      expect(partsOf(run!, Date.now())).toEqual({ "2027-01-05": 60_000 });
      setRun(null);
    });
  });
});

describe("a saved habits card", () => {
  const read = (raw: object) => parseElement(raw, () => undefined);
  const full = plan({
    habits: [habit({ at: "18:00", was: [{ until: "2027-01-03", full: 60, busy: 30 }] })], goals: [goal({ clients: ["Asha"], card: "m", kind: "money" })],
    days: { "2027-01-05": { busy: true, done: { read: 60 }, notes: { read: "Two chapters" } } }, light: [0], evening: "20:00", quiet: ["rest"],
  });

  it("is read back, and refused when it is broken", () => {
    expect(read(full)).toEqual(full);
    expect(() => read({ ...full, days: { soon: {} } })).toThrow();
    expect(() => read({ ...full, days: { "2027-01-05": { done: { read: -5 } } } })).toThrow();
    expect(() => read({ ...full, habits: [{ ...habit(), full: "x" }] })).toThrow();
    expect(read({ ...full, evening: "late", quiet: ["x"], light: [9] })).not.toHaveProperty("evening");
  });

  it("is described for Claude", () => {
    const text = describePlan({ ...full, goals: [goal({ name: "Books", value: 3, target: 24 })] }, "2027-01-06");
    expect(text).toContain("habit Reading: 2 h a day, 1 h on busy days, starts at 18:00");
    expect(text).toContain("goal Books: 3 of 24, until 2027-12-31, on time");
    expect(text).toContain("2027-01-05 (busy day): Reading 1 h of 1 h (Two chapters)");
  });
});
