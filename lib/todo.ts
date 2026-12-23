import { addDays, addMonth, isDay, isTime } from "./dates";
import { REMINDERS, REPEATS, type TodoItem } from "./types";

export type When = Omit<TodoItem, "text" | "done">;

/** The valid parts of when a task is due. Always in the same order, so that lists can be compared. */
export function whenOf(raw: { [K in keyof When]?: unknown } = {}): When {
  const { due, time, repeat, monthDay, remind } = raw;
  if (!isDay(due)) return {};
  const often = REPEATS.find((r) => r === repeat);
  const before = REMINDERS.find((r) => r === remind);
  return {
    due,
    ...(isTime(time) && { time }),
    ...(often && { repeat: often }),
    ...(often === "month" && Number.isInteger(monthDay) && (monthDay as number) > 28 && (monthDay as number) < 32 && { monthDay: monthDay as number }),
    ...(isTime(time) && before !== undefined && { remind: before }),
  };
}

/** The first day after both `due` and today on which a repeating task is due again. */
function nextTime({ due, repeat, monthDay, ...rest }: When, today: string): When {
  let day = due!;
  const wanted = monthDay ?? Number(day.slice(8));
  const isWeekend = () => [0, 6].includes(new Date(`${day}T12:00`).getDay());
  do {
    day = repeat === "month" ? addMonth(day, wanted) : addDays(day, repeat === "week" ? 7 : 1);
  } while (day <= today || (repeat === "weekdays" && isWeekend()));
  return whenOf({ ...rest, due: day, repeat, ...(wanted !== Number(day.slice(8)) && { monthDay: wanted }) });
}

/** Ticks or unticks a task. One that repeats stays open and moves on to its next day. */
export function tick(item: TodoItem, today: string): TodoItem {
  if (!item.done && item.repeat && item.due) return { text: item.text, done: false, ...nextTime(item, today) };
  return { ...item, done: !item.done };
}

/** When a task reminds, in milliseconds, or null. */
export function remindsAt({ done, due, time, remind }: TodoItem) {
  if (done || !due || !time || remind === undefined) return null;
  return new Date(`${due}T${time}`).getTime() - remind * 60_000;
}

/**
 * Takes over the edited text, where every line is a task. Ticks stay with their tasks:
 * lines before and after the edited part are recognised, whatever was added or removed between.
 * `origin` is the list as it was before editing began.
 */
export function editTodo(items: TodoItem[], text: string, origin = items): TodoItem[] {
  const lines = text.split("\n");
  const shorter = Math.min(items.length, lines.length);
  let before = 0;
  while (before < shorter && items[before]!.text === lines[before]) before++;
  let after = 0;
  while (
    after < shorter - before &&
    items[items.length - 1 - after]!.text === lines[lines.length - 1 - after]
  ) {
    after++;
  }
  const edited = lines.slice(before, lines.length - after);
  const old = items.slice(before, items.length - after);
  // Enter splits a task. Its tick goes to the part that was ticked to begin with, which is
  // the second one if a new task was written in front of it.
  const known = edited.findIndex((line) => origin.some((item) => (item.done || item.due) && item.text === line));
  const heir = old.length === 1 && edited.length > 1 && known >= 0 ? known : 0;
  const changed = edited.map((line, i) => {
    const from = old.length === 1 ? (i === heir ? old[0] : undefined) : old[i];
    return { text: line, done: !!from?.done && line.trim() !== "", ...whenOf(from) };
  });
  return [...items.slice(0, before), ...changed, ...items.slice(items.length - after)];
}
