import { addDays, daysBetween } from "./dates";
import { entriesIn, monthOf } from "./money";
import type { MoneyElement, PlanDay, PlanElement, PlanGoal, PlanHabit } from "./types";

/** Colours of habits. They are readable on dark and on light cards. */
export const HUES = ["#e0693d", "#4a8fe0", "#cf9a24", "#2ea574", "#d95c8b", "#8b76e0", "#2b9fb4", "#86993f"] as const;
export const hueOf = (habit: Pick<PlanHabit, "hue">) => HUES[habit.hue % HUES.length]!;

export const MAX_HABITS = 12;
export const MAX_GOALS = 24;
export const DAY_MINUTES = 24 * 60;

/** Finds a fitting icon by words in the name. */
const WORDS: [icon: string, words: RegExp][] = [
  ["video", /video|edit|film|reel|youtube/i],
  ["language", /german|deutsch|english|french|spanish|language|vocab|speak/i],
  ["gym", /gym|fitness|sport|workout|exercise|training|run|yoga/i],
  ["photo", /post|social|insta|photo|content/i],
  ["code", /\bai\b|code|coding|\bapps?\b|program|develop|web/i],
  ["book", /read|book/i],
  ["study", /study|college|school|exam|learn|course|uni/i],
  ["write", /writ|journal|blog/i],
  ["music", /music|guitar|piano|sing/i],
  ["art", /draw|paint|design|art\b/i],
  ["mind", /medita|mind|pray|breath/i],
  ["work", /work|job|client|business/i],
];
export const iconFor = (name: string) => WORDS.find(([, words]) => words.test(name))?.[0] ?? "star";

export const weekday = (day: string) => new Date(`${day}T12:00`).getDay();
export const isBusy = (el: PlanElement, day: string) => el.days[day]?.busy ?? !!el.light?.includes(weekday(day));

/** Minutes that are planned for a day, with the lengths that were true then. */
export function targetOf(el: PlanElement, habit: PlanHabit, day: string) {
  const lengths = habit.was?.find((old) => day < old.until) ?? habit;
  return isBusy(el, day) ? lengths.busy : lengths.full;
}
export const minutesOf = (el: PlanElement, habit: Pick<PlanHabit, "id">, day: string) => el.days[day]?.done?.[habit.id] ?? 0;
export const noteOf = (el: PlanElement, habit: Pick<PlanHabit, "id">, day: string) => el.days[day]?.notes?.[habit.id] ?? "";

/** Habits that can be filled in on a day. */
export const habitsOn = (el: PlanElement, day: string) => el.habits.filter((habit) => !habit.ended || day < habit.ended || minutesOf(el, habit, day) > 0);
/** Whether a day counts for a habit. */
const counts = (el: PlanElement, habit: PlanHabit, day: string) =>
  minutesOf(el, habit, day) > 0 || (day >= habit.since && (!habit.ended || day < habit.ended));

export const isMet = (el: PlanElement, habit: PlanHabit, day: string) => minutesOf(el, habit, day) >= targetOf(el, habit, day);
/** How much of a habit is done on a day, from 0 to 1. */
export function shareOf(el: PlanElement, habit: PlanHabit, day: string) {
  const target = targetOf(el, habit, day);
  const done = minutesOf(el, habit, day);
  return target ? Math.min(1, done / target) : done ? 1 : 0;
}

/** `share` ignores what went beyond a target, so that one habit can't stand in for another. */
export function totalsOn(el: PlanElement, day: string, only?: PlanHabit) {
  let done = 0;
  let plan = 0;
  let met = 0;
  for (const habit of only ? [only] : el.habits) {
    if (!counts(el, habit, day)) continue;
    const target = targetOf(el, habit, day);
    done += minutesOf(el, habit, day);
    plan += target;
    met += Math.min(minutesOf(el, habit, day), target);
  }
  return { done, plan, share: plan ? met / plan : done ? 1 : 0 };
}
/** True, false, or null for a day without a plan. */
function complete(el: PlanElement, day: string, only?: PlanHabit): boolean | null {
  const habits = (only ? [only] : el.habits).filter((habit) => counts(el, habit, day) && targetOf(el, habit, day) > 0);
  return habits.length ? habits.every((habit) => isMet(el, habit, day)) : null;
}
export const isComplete = (el: PlanElement, day: string, only?: PlanHabit) => complete(el, day, only) === true;

/** The first day that anything is known about. */
export const firstDay = (el: PlanElement) => [...el.habits.map((habit) => habit.since), ...Object.keys(el.days)].reduce((a, b) => (a < b ? a : b), "9999-12-31");

/** Days in a row that were finished. Today only counts once it is, and breaks nothing before. */
export function streakOf(el: PlanElement, today: string, only?: PlanHabit) {
  const first = firstDay(el);
  let streak = isComplete(el, today, only) ? 1 : 0;
  for (let day = addDays(today, -1); day >= first; day = addDays(day, -1)) {
    const done = complete(el, day, only);
    if (done === false) break;
    if (done) streak++;
  }
  return streak;
}

export const PERIODS = ["week", "month", "year"] as const;
export type Period = (typeof PERIODS)[number];

/** First and last day of the week, month or year around a day. `weekStart` is 0 for Sunday. */
export function rangeOf(period: Period, day: string, weekStart: number): [from: string, to: string] {
  if (period === "year") return [`${day.slice(0, 4)}-01-01`, `${day.slice(0, 4)}-12-31`];
  if (period === "week") {
    const from = addDays(day, -((weekday(day) - weekStart + 7) % 7));
    return [from, addDays(from, 6)];
  }
  const from = `${day.slice(0, 7)}-01`;
  return [from, addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1)];
}
export const daysIn = ([from, to]: readonly [string, string]) => Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));

/** Sums up to today, for one habit or all of them. */
export function sumOf(el: PlanElement, days: string[], today: string, only?: PlanHabit) {
  const sum = { done: 0, plan: 0, finished: 0, counted: 0 };
  for (const day of days) {
    if (day > today) break;
    const { done, plan } = totalsOn(el, day, only);
    sum.done += done;
    sum.plan += plan;
    if (plan) sum.counted++;
    if (isComplete(el, day, only)) sum.finished++;
  }
  return sum;
}

function withDay(el: PlanElement, day: string, change: (old: PlanDay) => PlanDay): PlanElement {
  const next = change(el.days[day] ?? {});
  const kept: PlanDay = {
    ...(next.busy !== undefined && { busy: next.busy }),
    ...(Object.keys(next.done ?? {}).length > 0 && { done: next.done }),
    ...(Object.keys(next.notes ?? {}).length > 0 && { notes: next.notes }),
  };
  const { [day]: _, ...days } = el.days;
  return { ...el, days: Object.keys(kept).length ? { ...days, [day]: kept } : days };
}
const put = <T>(map: Record<string, T> | undefined, key: string, value: T | null) => {
  const { [key]: _, ...rest } = map ?? {};
  return value === null ? rest : { ...rest, [key]: value };
};
export const withMinutes = (el: PlanElement, habit: string, day: string, minutes: number) => {
  const clean = Math.min(DAY_MINUTES, Math.max(0, Math.round(minutes)));
  return withDay(el, day, (old) => ({ ...old, done: put(old.done, habit, clean || null) }));
};
export const addMinutes = (el: PlanElement, habit: string, day: string, minutes: number) =>
  withMinutes(el, habit, day, minutesOf(el, { id: habit }, day) + minutes);
export const withNote = (el: PlanElement, habit: string, day: string, note: string) =>
  withDay(el, day, (old) => ({ ...old, notes: put(old.notes, habit, note.trim().slice(0, 300) || null) }));
export const withBusy = (el: PlanElement, day: string, busy: boolean) =>
  withDay(el, day, ({ busy: _, ...old }) => (busy === !!el.light?.includes(weekday(day)) ? old : { ...old, busy }));

/** Changes which days of the week are busy ones. Days that are over stay as they were. */
export function withLight(el: PlanElement, light: number[], today: string): PlanElement {
  let next: PlanElement = { ...el, light: [...light].sort() };
  for (let day = firstDay(el); day < today; day = addDays(day, 1)) next = withBusy(next, day, isBusy(el, day));
  return next;
}

/** Changes a habit. New lengths count from today on. */
export function withHabit(el: PlanElement, id: string, change: Partial<PlanHabit>, today: string): PlanElement {
  return {
    ...el,
    habits: el.habits.map((habit) => {
      if (habit.id !== id) return habit;
      const next = { ...habit, ...change };
      const same = next.full === habit.full && next.busy === habit.busy;
      if (same || habit.since >= today || habit.was?.at(-1)?.until === today) return next;
      return { ...next, was: [...(habit.was ?? []), { until: today, full: habit.full, busy: habit.busy }] };
    }),
  };
}
/** Takes a habit out from today on. If nothing was ever done, it goes completely. */
export function withoutHabit(el: PlanElement, id: string, today: string): PlanElement {
  const used = Object.entries(el.days).some(([day, { done }]) => day < today && done?.[id]);
  const goals = el.goals.filter((goal) => goal.habit !== id);
  if (used) return { ...withMinutes(el, id, today, 0), goals, habits: el.habits.map((habit) => (habit.id === id ? { ...habit, ended: today } : habit)) };
  const days = Object.keys(el.days).reduce((all, day) => withNote(withMinutes(all, id, day, 0), id, day, ""), el).days;
  return { ...el, goals, days, habits: el.habits.filter((habit) => habit.id !== id) };
}
export const activeHabits = (el: PlanElement) => el.habits.filter((habit) => !habit.ended);

export type Standing = {
  value: number;
  target: number;
  share: number;
  /** Where it should be today, from 0 to 1. Null without an end. */
  expected: number | null;
  state: "done" | "ahead" | "behind" | "open";
};

/** How far a goal is. `cards` are the Money cards of all canvases. */
export function standingOf(el: PlanElement, goal: PlanGoal, today: string, cards: Pick<MoneyElement, "id" | "entries">[] = []): Standing {
  const { kind, target, since, until } = goal;
  let value = goal.value;
  let start = kind === "number" ? goal.start : 0;
  let from = since;
  let to = until;
  if (kind === "hours") {
    const all = Object.entries(el.days).reduce((sum, [day, { done }]) => sum + (day >= since && (!until || day <= until) ? (done?.[goal.habit ?? ""] ?? 0) : 0), 0);
    value = all / 60;
  }
  if (kind === "money") {
    const entries = cards.find((card) => card.id === goal.card)?.entries ?? [];
    value = entriesIn(entries, monthOf(today)).reduce((sum, entry) => sum + (entry.kind === "in" && (!goal.clients?.length || goal.clients.includes(entry.client ?? "")) ? entry.amount : 0), 0);
    [from, to] = rangeOf("month", today, 1);
  }
  const done = start > target ? value <= target : value >= target;
  const way = target - start;
  const share = way ? Math.min(1, Math.max(0, (value - start) / way)) : done ? 1 : 0;
  const length = to ? daysBetween(from, to) + 1 : 0;
  const expected = kind === "once" || !to || length <= 0 ? null : Math.min(1, Math.max(0, daysBetween(from, today) / length));
  const late = kind === "once" ? !!until && today > until : expected !== null && share < expected - 0.01;
  return { value, target, share, expected, state: done ? "done" : late ? "behind" : expected === null ? "open" : "ahead" };
}

/** A round step for the buttons beside a number: 1 for 13 apps, 500 for 50,000 followers. */
export function stepOf(target: number) {
  if (target <= 200) return 1;
  const size = 10 ** Math.floor(Math.log10(target / 100));
  return Math.max(1, Math.floor(target / 100 / size) * size);
}

/** "1:05" */
export const formatClock = (minutes: number) => `${Math.floor(minutes / 60)}:${String(Math.floor(minutes) % 60).padStart(2, "0")}`;
/** "4 h", "30 min" or "1 h 30 min" */
export function formatSpan(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes) % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(" ") || "0 h";
}
const hoursOf = (minutes: number) => (minutes < 60_000 ? Math.round(minutes / 6) / 10 : Math.round(minutes / 60)).toLocaleString();
/** "2" and "of 4 h", which look different next to each other. */
export const ofHours = (done: number, plan: number): [string, string] => [hoursOf(done), plan ? `of ${hoursOf(plan)} h` : "h"];
/** "57.5 h" */
export const formatHours = (minutes: number) => `${hoursOf(minutes)} h`;
export const formatNumber = (value: number) =>
  Math.abs(value) >= 10_000 ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value) : (Math.round(value * 10) / 10).toLocaleString();
export const describeStreak = (days: number) => (days === 1 ? "1 day in a row" : `${days} days in a row`);
