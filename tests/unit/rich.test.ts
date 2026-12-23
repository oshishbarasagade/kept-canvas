import { describe, expect, it } from "vitest";
import { bendTo, pathOf, withEnds } from "@/lib/connect";
import { addDays, describeDay, describeDue, isDay, isTime } from "@/lib/dates";
import { remindsAt, tick, whenOf } from "@/lib/todo";
import { continueList, isRich, parseRich, plainRich, toggleBold, togglePrefix } from "@/lib/rich";
import { parseElement } from "@/lib/backup";
import { editTodo } from "@/lib/todo";
import type { ArrowElement } from "@/lib/types";

describe("formatting", () => {
  it("reads headings, lists, bold words and links", () => {
    expect(parseRich("# Trip\n- **Pack** bags\nsee [[Plan]]")).toEqual([
      { kind: "heading", runs: [{ text: "Trip" }] },
      { kind: "bullet", runs: [{ text: "Pack", bold: true }, { text: " bags" }] },
      { kind: "text", runs: [{ text: "see " }, { text: "Plan", link: "Plan" }] },
    ]);
    expect(plainRich("# Trip\n- **Pack** [[bags]]")).toBe("Trip\n• Pack bags");
  });

  it("leaves ordinary text alone", () => {
    for (const text of ["", "2 * 3 ** 4", "-5 degrees", "#tag", "a - b", "** **", "[x]"]) expect(isRich(text)).toBe(false);
  });

  it("turns bold on and off", () => {
    const on = toggleBold({ text: "a word here", start: 2, end: 7 });
    expect(on).toEqual({ text: "a **word** here", start: 4, end: 8 });
    expect(toggleBold(on)).toEqual({ text: "a word here", start: 2, end: 6 });
  });

  it("turns lines into a list and back", () => {
    const on = togglePrefix({ text: "x\n# a\nb", start: 3, end: 7 }, "- ");
    expect(on.text).toBe("x\n- a\n- b");
    expect(togglePrefix(on, "- ").text).toBe("x\na\nb");
    expect(togglePrefix({ text: "", start: 0, end: 0 }, "# ")).toEqual({ text: "# ", start: 2, end: 2 });
  });

  it("goes on with a list and ends it", () => {
    expect(continueList({ text: "- a", start: 3, end: 3 })).toEqual({ text: "- a\n- ", start: 6, end: 6 });
    expect(continueList({ text: "- a\n- ", start: 6, end: 6 })).toEqual({ text: "- a\n", start: 4, end: 4 });
    expect(continueList({ text: "a", start: 1, end: 1 })).toBeNull();
  });
});

describe("dates", () => {
  it("tells today, late and later apart", () => {
    expect(describeDay("2027-03-01", "2027-03-01")).toEqual({ text: "Today", state: "today" });
    expect(describeDay("2027-02-28", "2027-03-01")).toEqual({ text: "Yesterday", state: "late" });
    expect(describeDay("2027-03-02", "2027-03-01")).toEqual({ text: "Tomorrow", state: "later" });
    expect(describeDay("2027-05-02", "2027-03-01").state).toBe("later");
    expect([isDay("2027-13-01"), isDay("1.1.27"), isDay("2027-01-31")]).toEqual([false, false, true]);
  });

  it("knows times, and when a task of today is late", () => {
    expect([isTime("09:30"), isTime("24:00"), isTime("9:30")]).toEqual([true, false, false]);
    expect(describeDue("2027-03-01", "17:30", "2027-03-01", "17:30").state).toBe("today");
    expect(describeDue("2027-03-01", "17:30", "2027-03-01", "17:31").state).toBe("late");
    expect(describeDue("2027-03-02", "08:00", "2027-03-01", "17:31").state).toBe("later");
    expect(describeDue("2027-03-01", undefined, "2027-03-01", "23:59")).toEqual({ text: "Today", state: "today" });
    expect(addDays("2028-02-28", 2)).toBe("2028-03-01");
  });

  it("moves repeating tasks to their next day", () => {
    const next = (when: object, now = "2027-01-15") => tick({ text: "x", done: false, ...when }, now);
    expect(next({ due: "2027-01-15", time: "09:00", repeat: "day", remind: 10 })).toEqual({
      text: "x", done: false, due: "2027-01-16", time: "09:00", repeat: "day", remind: 10,
    });
    expect(next({ due: "2027-01-01", repeat: "week" }).due).toBe("2027-01-22");
    // A Friday.
    expect(next({ due: "2027-01-15", repeat: "weekdays" }).due).toBe("2027-01-18");
    // The 31st comes back after a short month.
    const february = next({ due: "2027-01-31", repeat: "month" });
    expect(february).toMatchObject({ due: "2027-02-28", monthDay: 31 });
    const march = tick(february, "2027-02-28");
    expect(march).toEqual({ text: "x", done: false, due: "2027-03-31", repeat: "month" });
    expect(next({ due: "2027-12-05", repeat: "month" }).due).toBe("2028-01-05");
    expect(next({}).done).toBe(true);
  });

  it("knows when a task reminds, and drops what makes no sense", () => {
    const task = { text: "x", done: false, due: "2027-01-15", time: "09:00", remind: 60 as const };
    expect(remindsAt(task)).toBe(new Date("2027-01-15T08:00").getTime());
    expect(remindsAt({ ...task, done: true })).toBe(null);
    expect(whenOf({ time: "09:00", repeat: "day" })).toEqual({});
    expect(whenOf({ due: "2027-01-15", remind: 10, repeat: "never", monthDay: 31 })).toEqual({ due: "2027-01-15" });
  });

  it("keeps the date with its task while the list is edited", () => {
    const items = [{ text: "a", done: false, due: "2027-01-01", time: "09:00" }, { text: "b", done: true }];
    expect(editTodo(items, "new\na\nb")).toEqual([{ text: "new", done: false }, ...items]);
    expect(editTodo(items, "ax\nb")[0]).toEqual({ text: "ax", done: false, due: "2027-01-01", time: "09:00" });
  });
});

describe("bent arrows", () => {
  const arrow: ArrowElement = {
    id: "a", canvasId: "c", type: "arrow", head: true, z: 1, x: 0, y: 0, width: 1, height: 1,
    start: { x: 0, y: 0 }, end: { x: 100, y: 0 },
  };
  it("go through the point they are bent to, and their box holds the curve", () => {
    const bent = withEnds({ ...arrow, bend: bendTo(arrow, { x: 50, y: 40 }) }, arrow.start, arrow.end);
    expect(pathOf(bent)[12]).toEqual({ x: 50, y: 40 });
    expect(bent).toMatchObject({ x: 0, y: 0, width: 100, height: 40 });
  });
});

describe("new kinds of items from outside", () => {
  const base = { id: "a", canvasId: "c", x: 0, y: 0, width: 10, height: 10, z: 1 };
  const read = (raw: object) => parseElement({ ...base, ...raw }, () => undefined);
  it("keeps what is valid and drops the rest", () => {
    expect(read({ type: "table", cells: [["a", "b"]] })).toMatchObject({ cells: [["a", "b"]] });
    expect(() => read({ type: "table", cells: [["a"], ["b", "c"]] })).toThrow();
    expect(() => read({ type: "table", cells: [[]] })).toThrow();
    expect(() => read({ type: "board" })).toThrow();
    expect(read({ type: "todo", items: [{ text: "x", done: false, due: "soon" }] })).toMatchObject({ items: [{ text: "x", done: false }] });
    expect(read({ type: "todo", items: [{ text: "x", due: "2027-01-01", time: "9" }, { text: "y", time: "09:00" }, { text: "z", due: "2027-01-01", time: "09:00" }] })).toMatchObject({
      items: [{ text: "x", done: false, due: "2027-01-01" }, { text: "y", done: false }, { text: "z", done: false, due: "2027-01-01", time: "09:00" }],
    });
    expect(read({ type: "note", text: "", group: "g", labels: [{ text: "Idea", color: "zzz" }, 5] })).toMatchObject({
      group: "g", labels: [{ text: "Idea", color: "graphite" }],
    });
  });
});
