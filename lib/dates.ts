/** Days are kept as text such as "2027-01-31", in the time zone of the user. */
export const isDay = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));

export const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export function dayOf(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** How many days from `from` to `to`. Negative if `to` came first. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export const today = () => dayOf(new Date());
export const clock = () => new Date().toTimeString().slice(0, 5);

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T12:00`);
  date.setDate(date.getDate() + days);
  return dayOf(date);
}

/** Weeks start on Sunday or Monday (or Saturday), depending on the country. */
export function firstWeekday() {
  const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7;
}

/** The same day of the next month, or its last day if the month is too short. */
export function addMonth(day: string, monthDay: number) {
  const [year, month] = day.split("-").map(Number) as [number, number];
  const last = new Date(year, month + 1, 0).getDate();
  return dayOf(new Date(year, month, Math.min(monthDay, last), 12));
}

/** "09:00" as minutes since midnight, and back. */
export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const fromMinutes = (minutes: number) =>
  [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, "0")).join(":");

export const describeTime = (time: string) =>
  new Date(`2000-01-01T${time}`).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

type Due = { text: string; state: "today" | "late" | "later" };

/** How the date and time of a task read. A task of today is late once its time has passed. */
export function describeDue(due: string, time: string | undefined, day: string, now: string): Due {
  const { text, state } = describeDay(due, day);
  if (!time) return { text, state };
  return { text: `${text}, ${describeTime(time)}`, state: state === "today" && time < now ? "late" : state };
}

/** How a date reads next to a task. */
export function describeDay(day: string, now: string): Due {
  const days = Math.round((Date.parse(day) - Date.parse(now)) / 86_400_000);
  const state = days === 0 ? "today" : days < 0 ? "late" : "later";
  if (days === 0) return { text: "Today", state };
  if (days === 1) return { text: "Tomorrow", state };
  if (days === -1) return { text: "Yesterday", state };
  const sameYear = day.slice(0, 4) === now.slice(0, 4);
  const text = new Date(`${day}T00:00`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(!sameYear && { year: "2-digit" }),
  });
  return { text, state };
}
