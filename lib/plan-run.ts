import { create } from "zustand";
import { addDays, dayOf } from "./dates";
import { addMinutes } from "./plan";
import type { PlanElement } from "./types";

/** The habit that is being worked on. It lives beside the workspace, so it goes on when the canvas changes or Kept is closed. */
export type Run = {
  plan: string;
  canvas: string;
  habit: string;
  name: string;
  hue: number;
  /** What was planned and already done that day, for as long as the card is not at hand. */
  target: number;
  before: number;
  /** When it was last started, or null while it stands still. */
  since: number | null;
  /** Milliseconds from before that, for every day. */
  parts: Record<string, number>;
  /** Messages that were shown. */
  said: string[];
};

const KEY = "kept-plan-run";

function load(): Run | null {
  try {
    const run = JSON.parse(localStorage.getItem(KEY) ?? "null") as Run | null;
    const valid =
      !!run && [run.plan, run.canvas, run.habit, run.name].every((v) => typeof v === "string") && (run.since === null || Number.isFinite(run.since)) &&
      Number.isFinite(run.hue) && Array.isArray(run.said) && !!run.parts && Object.values(run.parts).every(Number.isFinite);
    return valid ? run : null;
  } catch {
    return null;
  }
}

export const useRun = create<{ run: Run | null }>()(() => ({ run: typeof localStorage === "undefined" ? null : load() }));

export function setRun(run: Run | null) {
  useRun.setState({ run });
  try {
    if (run) localStorage.setItem(KEY, JSON.stringify(run));
    else localStorage.removeItem(KEY);
  } catch {
    // It then only lasts until the page is closed.
  }
}

/** Milliseconds of work for each day. Work past midnight belongs to both days. */
export function partsOf({ since, parts }: Pick<Run, "since" | "parts">, now: number): Record<string, number> {
  if (since === null || now <= since) return parts;
  const all = { ...parts };
  for (let from = since; from < now; ) {
    const day = dayOf(new Date(from));
    const to = Math.min(now, new Date(`${addDays(day, 1)}T00:00`).getTime());
    all[day] = (all[day] ?? 0) + to - from;
    from = to;
  }
  return all;
}
export const elapsedOf = (run: Pick<Run, "since" | "parts">, now: number) => Object.values(partsOf(run, now)).reduce((a, b) => a + b, 0);

/** The card as it would be if the work ended now. */
export function withRun(el: PlanElement, run: Run | null, now: number): PlanElement {
  if (run?.plan !== el.id) return el;
  return Object.entries(partsOf(run, now)).reduce((plan, [day, ms]) => addMinutes(plan, run.habit, day, Math.floor(ms / 60_000)), el);
}
