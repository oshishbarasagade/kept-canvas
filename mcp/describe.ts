import { addDays, today } from "../lib/dates";
import { byCategory, clientsOf, entriesIn, formatMoney, monthOf, shiftMonth, totalsOf, unpaidOf } from "../lib/money";
import { activeHabits, describeStreak, formatSpan, isBusy, minutesOf, noteOf, standingOf, streakOf, targetOf } from "../lib/plan";
import { type CanvasElement, isFile, textOf, type MoneyElement, type PlanElement, type TodoItem } from "../lib/types";
import { frameOf, nameOf, shortId, type Workspace } from "./workspace";

/** Turns items into text that is easy to read for a language model. */

export const formatSize = (bytes: number) =>
  bytes < 1024 ** 2 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;

export function formatTime(seconds: number) {
  const tenths = Math.round(seconds * 10);
  const s = tenths / 10;
  const rest = (s % 60).toFixed(tenths % 10 ? 1 : 0);
  return `${Math.floor(s / 60)}:${rest.padStart(tenths % 10 ? 4 : 2, "0")}`;
}

const indent = (text: string, by: string) => text.split("\n").map((line) => by + line).join("\n");

const TYPE_NAMES: Partial<Record<CanvasElement["type"], string>> = { todo: "to-do list", draw: "drawing", board: "canvas card", money: "money card", plan: "habits card" };
export const typeName = (type: CanvasElement["type"]) => TYPE_NAMES[type] ?? type;

export const TYPES = [
  "note", "text", "todo", "image", "video", "audio", "link", "frame", "table", "board", "shape", "arrow", "draw", "emoji", "countdown", "money", "plan",
] as const satisfies CanvasElement["type"][];

/** "3 notes, 1 video" */
export function countTypes(elements: CanvasElement[]) {
  const counts = TYPES.flatMap((type) => {
    const n = elements.filter((el) => el.type === type).length;
    return n ? [`${n} ${typeName(type)}${n === 1 || type === "audio" ? "" : "s"}`] : [];
  });
  return counts.join(", ") || "empty";
}

export const taskLine = (item: TodoItem) =>
  `[${item.done ? "x" : " "}] ${item.text}${item.due ? ` (due ${item.due}${item.time ? ` ${item.time}` : ""}${item.repeat ? `, repeats: ${item.repeat}` : ""})` : ""}`;

function label(ws: Workspace, id: string | undefined) {
  const el = id && ws.elements.find((e) => e.id === id);
  if (!el) return "(nothing)";
  const name = nameOf(ws, el);
  return `${name ? `“${name}” ` : ""}(${typeName(el.type)} [${shortId(el.id)}])`;
}

const MONTHS_SHOWN = 12;

/** The sums of the last months, and every entry of them. Repeating entries count in each month. */
export function describeMoney(el: MoneyElement, now: string) {
  const clients = clientsOf(el);
  const known = clients.length ? `clients: ${clients.join(", ")}` : "";
  if (!el.entries.length) return ["(no entries yet)", known].filter(Boolean).join("\n");
  const money = (amount: number) => formatMoney(amount, el.currency);
  const blocks = Array.from({ length: MONTHS_SHOWN }, (_, i) => shiftMonth(now, -i)).flatMap((month) => {
    const entries = entriesIn(el.entries, month);
    if (!entries.length) return [];
    const { income, spent, left } = totalsOf(entries);
    const spending = byCategory(entries).map(([category, amount]) => `${category} ${money(amount)}`).join(", ");
    return [
      `${month}: income ${money(income)}, expenses ${money(spent)}, left ${money(left)}${spending ? `. Spent on: ${spending}` : ""}`,
      ...entries.map((entry) => `    ${entry.day} ${entry.kind === "in" ? "+" : "-"}${money(entry.amount)} ${entry.category}${entry.client ? `, client: ${entry.client}` : ""}${entry.note ? `: ${entry.note}` : ""}${entry.monthly ? " (every month)" : ""}`),
    ];
  });
  const unpaid = unpaidOf(el.entries);
  const waiting = unpaid.length
    ? [
        `not paid yet, not part of the sums below: ${money(totalsOf(unpaid).income)}`,
        ...unpaid.map((entry) => `    ${entry.day} ${money(entry.amount)}${entry.client ? `, client: ${entry.client}` : ""}${entry.note ? `: ${entry.note}` : ""}`),
      ]
    : [];
  return [`amounts in ${el.currency}, last ${MONTHS_SHOWN} months`, ...(known ? [known] : []), ...waiting, ...blocks].join("\n");
}

const DAYS_SHOWN = 14;

/** Habits with their hours, what was done on the last days, and how far the goals are. */
export function describePlan(el: PlanElement, now: string, elements: CanvasElement[] = []) {
  const habits = activeHabits(el);
  if (!habits.length && !el.goals.length) return "(no habits yet)";
  const cards = elements.filter((other) => other.type === "money");
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(now, -i)).filter((day) => el.days[day]?.done);
  return [
    ...habits.map((habit) => `habit ${habit.name}: ${formatSpan(habit.full)} a day, ${formatSpan(habit.busy)} on busy days${habit.at ? `, starts at ${habit.at}` : ""}, ${describeStreak(streakOf(el, now, habit))}`),
    ...el.goals.map((goal) => {
      const { value, target, expected, state } = standingOf(el, goal, now, cards);
      const currency = cards.find((card) => card.id === goal.card)?.currency ?? "USD";
      const show = (n: number) => (goal.kind === "money" ? formatMoney(n, currency) : `${Math.round(n * 10) / 10}${goal.kind === "hours" ? " h" : ""}`);
      const place = goal.kind === "once" ? (state === "done" ? "done" : "open") : `${show(value)} of ${show(target)}${goal.kind === "money" ? " this month" : ""}`;
      return `goal ${goal.name}: ${place}${goal.until ? `, until ${goal.until}` : ""}${state === "behind" ? ", behind" : state === "ahead" && expected !== null ? ", on time" : ""}`;
    }),
    ...(days.length ? [`last ${DAYS_SHOWN} days:`] : []),
    ...days.map((day) => `    ${day}${isBusy(el, day) ? " (busy day)" : ""}: ${el.habits.filter((habit) => minutesOf(el, habit, day)).map((habit) => `${habit.name} ${formatSpan(minutesOf(el, habit, day))} of ${formatSpan(targetOf(el, habit, day))}${noteOf(el, habit, day) ? ` (${noteOf(el, habit, day)})` : ""}`).join(", ")}`),
  ].join("\n");
}

export function describe(ws: Workspace, el: CanvasElement): string {
  const lock = (el.locked ? ", locked" : "") + (el.labels ? `, labels: ${el.labels.map((l) => l.text).join(", ")}` : "");
  const head = `- ${typeName(el.type)} [${shortId(el.id)}]${lock}`;
  const color = "color" in el && el.color ? ` (${el.color})` : "";
  if (el.type === "note" || el.type === "text") {
    if (!el.text.trim()) return `${head}${color}: (empty)`;
    return el.text.includes("\n") ? `${head}${color}:\n${indent(el.text, "    ")}` : `${head}${color}: ${el.text}`;
  }
  if (el.type === "todo") {
    const done = el.items.filter((item) => item.done).length;
    const items = el.items.map((item) => `    ${taskLine(item)}`).join("\n");
    return `${head}${color}, ${done} of ${el.items.length} done:\n${items}`;
  }
  if (isFile(el)) {
    const media = ws.media.get(el.assetId)!;
    const facts = [
      ...(el.type === "audio" ? (el.duration ? [formatTime(el.duration)] : []) : [`${media.width}×${media.height}`]),
      formatSize(media.size),
      ...("animated" in el && el.animated ? ["animated"] : []),
      ...("crop" in el && el.crop ? ["cropped on the canvas"] : []),
      ...("filter" in el && el.filter ? [`filter: ${el.filter}`] : []),
    ];
    const title = el.type === "audio" && el.name !== media.name.replace(/\.[^.]+$/, "") ? `“${el.name}”, ` : "";
    return `${head}: ${title}${media.name} (${facts.join(", ")})\n    file: ${media.file}`;
  }
  if (el.type === "link") {
    const title = el.title || el.preview?.title;
    const about = [el.caption, el.preview?.description].filter(Boolean).join("\n    ");
    return `${head}: ${title ? `${title} – ` : ""}${el.url}${about ? `\n    ${about}` : ""}`;
  }
  if (el.type === "table") return `${head}${color}:\n${el.cells.map((row) => `    | ${row.join(" | ").replace(/\n/g, " ")} |`).join("\n")}`;
  if (el.type === "board") {
    const canvas = ws.canvases.find((c) => c.id === el.target);
    return `${head}${color}: ${canvas ? `opens the canvas “${canvas.name}” [${shortId(canvas.id)}]` : "its canvas was deleted"}`;
  }
  if (el.type === "emoji") return `${head}: ${el.emoji} ${el.name}`;
  if (el.type === "countdown") return `${head}${color}: ${el.title || "Countdown"}, until ${el.date}`;
  if (el.type === "money") return `${head}${color}: ${el.title || "Money"}\n${indent(describeMoney(el, monthOf(today())), "    ")}`;
  if (el.type === "plan") return `${head}${color}: ${el.title || "Habits"}\n${indent(describePlan(el, today(), ws.elements), "    ")}`;
  if (el.type === "frame" && el.stack) return `- column [${shortId(el.id)}]${lock}${color}: ${el.title || "(untitled)"}`;
  if (el.type === "frame") return `${head}${color}: ${el.title || "(untitled)"}`;
  if (el.type === "arrow") {
    const word = el.head ? "→" : "—";
    return `- ${el.head ? "arrow" : "line"} [${shortId(el.id)}]${lock}${color}: ${label(ws, el.startId)} ${word} ${label(ws, el.endId)}${el.text ? ` “${el.text}”` : ""}`;
  }
  return `${head}${color}${el.type === "shape" ? `: ${el.kind}` : ""}`;
}

/** Top to bottom, and left to right for items that start at about the same height. */
export function readingOrder(elements: CanvasElement[]): CanvasElement[] {
  const rest = [...elements].sort((a, b) => a.y - b.y || a.x - b.x);
  const result: CanvasElement[] = [];
  while (rest.length) {
    const line = rest[0]!.y + Math.min(rest[0]!.height / 2, 80);
    const end = rest.findIndex((el) => el.y > line);
    result.push(...rest.splice(0, end === -1 ? rest.length : end).sort((a, b) => a.x - b.x));
  }
  return result;
}

/** Items in reading order, with the contents of frames below their frame. */
export function outline(elements: CanvasElement[]): { el: CanvasElement; depth: number }[] {
  const children = new Map<string, CanvasElement[]>();
  for (const el of elements) {
    // Arrows run between items, so they come last, as a list of connections.
    const parent = el.type === "arrow" ? "arrows" : (frameOf(el, elements)?.id ?? "");
    children.set(parent, [...(children.get(parent) ?? []), el]);
  }
  const walk = (parent: string, depth: number): { el: CanvasElement; depth: number }[] =>
    readingOrder(children.get(parent) ?? []).flatMap((el) => [
      { el, depth },
      ...(el.type === "frame" ? walk(el.id, depth + 1) : []),
    ]);
  return [...walk("", 0), ...walk("arrows", 0)];
}

/** Long answers are cut between items, and say how to get the rest. */
const MAX_CHARS = 30_000;

export function page(blocks: string[], offset: number) {
  let size = 0;
  let end = offset;
  while (end < blocks.length && (end === offset || size + blocks[end]!.length <= MAX_CHARS)) {
    size += blocks[end]!.length + 1;
    end++;
  }
  const more = blocks.length - end;
  return blocks.slice(offset, end).join("\n") + (more > 0 ? `\n\n${more} more. Continue with offset ${end}.` : "");
}

export const indented = (text: string, depth: number) => (depth ? indent(text, "    ".repeat(depth)) : text);

/** All words have to appear, in any order. */
export function matches(ws: Workspace, el: CanvasElement, query: string) {
  const text = `${textOf(el)} ${nameOf(ws, el)} ${(el.labels ?? []).map((l) => l.text).join(" ")}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}
