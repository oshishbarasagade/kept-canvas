/** Days are kept as text such as "2027-01-31", in the time zone of the user. */
export const isDay = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));

export function dayOf(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const today = () => dayOf(new Date());

/** How a date reads next to a task. */
export function describeDay(day: string, now: string): { text: string; state: "today" | "late" | "later" } {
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
