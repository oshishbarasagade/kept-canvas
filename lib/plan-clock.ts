import { addDays, dayOf } from "./dates";
import { db } from "./db";
import { allowSound, chime } from "./focus";
import { activeHabits, addMinutes, formatSpan, isMet, minutesOf, targetOf } from "./plan";
import { elapsedOf, partsOf, type Run, setRun, useRun, withRun } from "./plan-run";
import { fit } from "./measure";
import { notify } from "./reminders";
import { getState, toast, useStore } from "./store";
import type { MoneyElement, PlanAlert, PlanElement, PlanHabit } from "./types";
import { changeCanvas, goToElement } from "./workspace";

const MINUTE = 60_000;
/** Work without a break after which one is suggested, and with which it was probably forgotten. */
const REST = 50 * MINUTE;
const LONG = 5 * 60 * MINUTE;
export const EVENING = "21:00";

export const mayNotify = () => {
  allowSound();
  if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
};

/** Starts the clock for a habit. Another one that is running is finished first. */
export async function startRun(el: PlanElement, habit: PlanHabit) {
  // Browsers only allow both of these right after a click.
  mayNotify();
  if (useRun.getState().run && !(await finishRun())) return;
  const day = dayOf(new Date());
  const now = getState().elements[el.id];
  const plan = now?.type === "plan" ? now : el;
  setRun({
    plan: el.id, canvas: el.canvasId, habit: habit.id, name: habit.name, hue: habit.hue, since: Date.now(), parts: {},
    target: targetOf(plan, habit, day), before: minutesOf(plan, habit, day),
    // Work beyond the plan needs no message about it.
    said: isMet(plan, habit, day) ? ["done"] : [],
  });
}

export function pauseRun() {
  const { run } = useRun.getState();
  if (run) setRun({ ...run, parts: partsOf(run, Date.now()), since: null, said: run.said.filter((what) => !what.startsWith("rest")) });
}
export function resumeRun() {
  const { run } = useRun.getState();
  allowSound();
  if (run && run.since === null) setRun({ ...run, since: Date.now() });
}

/** Ends the work and adds its time to the card, wherever that is. False if it could not be saved. */
export async function finishRun(): Promise<boolean> {
  const { run } = useRun.getState();
  if (!run) return true;
  const now = Date.now();
  if (elapsedOf(run, now) < MINUTE / 2) {
    setRun(null);
    toast("That was less than a minute, so nothing was added.");
    return true;
  }
  let result = "unread" as "unread" | "saved" | "locked" | "gone";
  const saved = await changeCanvas(run.canvas, [], (current) => {
    const el = current[run.plan];
    result = "gone";
    if (el?.type !== "plan" || !el.habits.some((habit) => habit.id === run.habit)) return [];
    if (el.locked) return ((result = "locked"), []);
    result = "saved";
    // In the same moment, so that the time is never shown twice.
    setRun(null);
    return [Object.entries(partsOf(run, now)).reduce((plan, [day, ms]) => addMinutes(plan, run.habit, day, Math.round(ms / MINUTE)), el)].map(fit);
  });
  if (result === "unread" || (!saved && getState().canvasId !== run.canvas)) {
    // Nothing is lost: it stands still until it can be saved.
    setRun({ ...run, parts: partsOf(run, now), since: null });
    toast("Your time couldn’t be saved yet. Try to finish again.");
    return false;
  }
  const span = formatSpan(Math.max(1, Math.round(elapsedOf(run, now) / MINUTE)));
  if (result === "locked") {
    pauseRun();
    toast("The card is locked. Unlock it to add your time.");
    return false;
  }
  if (result === "gone") {
    setRun(null);
    toast(`The card with “${run.name}” is no longer there, so ${span} couldn’t be added.`);
  }
  return true;
}

/** Forgets the time, for a clock that was left running by mistake. */
export function discardRun() {
  const { run } = useRun.getState();
  if (!run) return;
  const kept: Run = { ...run, parts: partsOf(run, Date.now()), since: null };
  setRun(null);
  toast("The time was thrown away.", { label: "Undo", run: () => !useRun.getState().run && setRun(kept) });
}

/** Opens a card, also on another canvas. */
export async function openPlan(id: string, canvasId: string) {
  const el = getState().elements[id] ?? (await db.elements.get(id));
  if (el?.type !== "plan") return void toast("The card is no longer there.");
  if (canvasId !== getState().canvasId) await goToElement(el);
  if (getState().elements[id]) useStore.setState({ planId: id });
}

/** All items of one kind, of every canvas. */
async function everywhere<T extends "plan" | "money">(type: T) {
  const { canvasId, elements } = getState();
  const others = await db.elements.where("canvasId").notEqual(canvasId).toArray();
  return [...Object.values(elements), ...others].filter((el): el is Extract<typeof el, { type: T }> => el.type === type);
}
export const allMoney = (): Promise<MoneyElement[]> => everywhere("money");

function say(title: string, body: string, open: () => void, label = "Show") {
  toast(`${title}. ${body}`, { label, run: open }, { duration: 60_000 });
  void notify(title, body, open);
  chime();
}

/** Messages about the work that is going on. */
function checkRun() {
  const { run } = useRun.getState();
  if (!run || run.since === null) return;
  const now = Date.now();
  const card = getState().elements[run.plan];
  const el = card?.type === "plan" ? card : null;
  const habit = el?.habits.find((one) => one.id === run.habit);
  const wants = (what: PlanAlert) => !el?.quiet?.includes(what);
  const day = dayOf(new Date(now));
  const show = () => void openPlan(run.plan, run.canvas);
  const elapsed = elapsedOf(run, now);
  const target = el && habit ? targetOf(el, habit, day) : run.target;
  const done = el && habit ? minutesOf(withRun(el, run, now), habit, day) : run.before + Math.floor((partsOf(run, now)[day] ?? 0) / MINUTE);
  const rest = `rest${Math.floor((now - run.since) / REST)}`;
  const heard = (what: string) => setRun({ ...run, said: [...run.said, what] });
  if (elapsed >= LONG && !run.said.includes("long")) {
    heard("long");
    if (wants("long")) say(`Still working on ${run.name}?`, `The clock has been running for ${formatSpan(elapsed / MINUTE)}`, show);
  } else if (target > 0 && done >= target && !run.said.includes("done")) {
    heard("done");
    if (wants("done")) say(`${run.name} is done`, `You reached your ${formatSpan(target)} for today`, show);
  } else if (rest !== "rest0" && !run.said.includes(rest)) {
    heard(rest);
    if (wants("rest")) say("Time for a short break", `You have worked on ${run.name} for ${formatSpan(Math.floor((now - run.since) / MINUTE))} without one`, show);
  }
}

const KEY = "kept-plan-reminded";
/** Messages for a time that is long over help nobody. */
const FRESH = 30 * MINUTE;

/** Times at which something starts, and the evening, since the last look. */
async function checkTimes() {
  const now = Date.now();
  const last = Math.max(Number(localStorage.getItem(KEY)) || now, now - FRESH);
  localStorage.setItem(KEY, String(now));
  const day = dayOf(new Date(now));
  const isNow = (time: string) =>
    [day, addDays(day, -1)].some((date) => {
      const at = new Date(`${date}T${time}`).getTime();
      return at > last && at <= now;
    });
  const { run } = useRun.getState();
  for (const card of await everywhere("plan")) {
    const el = withRun(card, run, now);
    const show = () => void openPlan(el.id, el.canvasId);
    const open = activeHabits(el).filter((habit) => targetOf(el, habit, day) > 0 && !isMet(el, habit, day));
    if (!el.quiet?.includes("start")) {
      for (const habit of open) {
        if (!habit.at || !isNow(habit.at) || (run?.plan === el.id && run.habit === habit.id)) continue;
        say(`Time for ${habit.name}`, `${formatSpan(targetOf(el, habit, day) - minutesOf(el, habit, day))} to go today`, show);
      }
    }
    if (!el.quiet?.includes("evening") && open.length && isNow(el.evening ?? EVENING)) {
      say("Still open today", open.map((habit) => `${habit.name} ${formatSpan(targetOf(el, habit, day) - minutesOf(el, habit, day))}`).join(", "), show);
    }
  }
}

/** Runs for as long as the app is open. */
export function watchPlans() {
  let queue = Promise.resolve();
  const times = () => (queue = queue.then(checkTimes).catch(console.warn));
  times();
  checkRun();
  const timer = setInterval(checkRun, 1000);
  const stop = useStore.subscribe((state, before) => {
    if (state.clock !== before.clock) times();
  });
  return () => {
    clearInterval(timer);
    stop();
  };
}
