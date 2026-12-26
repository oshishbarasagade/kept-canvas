import { COLUMN, nextInColumn } from "./columns";
import { COUNTDOWN, fit, MONEY, NOTE, PLAN } from "./measure";
import { guessCurrency } from "./money";
import { commit, createAndEdit, getState, select, topZ, toolColor, useStore } from "./store";
import type { CountdownElement, FrameElement, MoneyElement, NoteColor, PlanElement, Point } from "./types";

const COLUMNS: [title: string, color: NoteColor][] = [["To do", "sky"], ["Doing", "sand"], ["Done", "sage"]];

/** Three columns side by side, behind everything that is there. */
export function addKanban(at: Point) {
  const { elements, canvasId } = getState();
  const step = COLUMN.width + 20;
  const z = Object.values(elements).reduce((min, el) => Math.min(min, el.z), 1) - COLUMNS.length;
  const height = 320;
  const columns = COLUMNS.map(([title, color], i): FrameElement => ({
    id: crypto.randomUUID(), canvasId, type: "frame", title, color, stack: true, z: z + i,
    x: at.x + (i - 1) * step - COLUMN.width / 2, y: at.y - height / 2, width: COLUMN.width, height,
  }));
  commit(Object.fromEntries(columns.map((el) => [el.id, el])), { immediate: true });
  select(columns.map((el) => el.id));
}

/** A new note at the end of a column, ready to be written. */
export function addCard(column: FrameElement) {
  const { canvasId, elements } = getState();
  createAndEdit(
    fit({
      id: crypto.randomUUID(), canvasId, type: "note", text: "", z: topZ() + 1,
      ...nextInColumn(column, Object.values(elements)), width: column.width - COLUMN.padding * 2, height: NOTE.padding * 2,
    }),
  );
}

/** Turns a frame into a column, or back into a normal frame. */
export function toggleColumn(id: string) {
  const el = getState().elements[id];
  if (el?.type !== "frame" || el.locked) return;
  const { stack, ...plain } = el;
  commit({ [id]: stack ? plain : { ...el, stack: true } });
}

export function addCountdown(title: string, date: string, at: Point) {
  const { width, height } = COUNTDOWN;
  const el: CountdownElement = {
    id: crypto.randomUUID(), canvasId: getState().canvasId, type: "countdown", title, date, z: topZ() + 1,
    x: at.x - width / 2, y: at.y - height / 2, width, height, ...toolColor("countdown"),
  };
  commit({ [el.id]: el }, { immediate: true });
  select([el.id]);
}

export function changeCountdown(id: string, title: string, date: string) {
  const el = getState().elements[id];
  if (el?.type === "countdown" && !el.locked) commit({ [id]: { ...el, title, date } });
}

/** A new card for income and expenses, which opens right away. */
export function addMoney(at: Point) {
  const { width, height } = MONEY;
  const { canvasId, elements } = getState();
  // The same currency as before, if there is one already.
  const other = Object.values(elements).findLast((el) => el.type === "money");
  const currency = other?.currency ?? guessCurrency(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language);
  const el: MoneyElement = {
    id: crypto.randomUUID(), canvasId, type: "money", title: "", currency, entries: [], z: topZ() + 1,
    x: at.x - width / 2, y: at.y - height / 2, width, height, ...toolColor("money"),
  };
  commit({ [el.id]: el }, { immediate: true });
  select([el.id]);
  useStore.setState({ moneyId: el.id, tool: "select" });
}

export function changeMoney(id: string, change: Partial<Pick<MoneyElement, "title" | "currency" | "entries" | "clients">>) {
  const el = getState().elements[id];
  if (el?.type === "money" && !el.locked) commit({ [id]: { ...el, ...change } }, { immediate: true });
}

/** A new card for habits and goals, which opens right away. */
export function addPlan(at: Point) {
  const el: PlanElement = fit({
    id: crypto.randomUUID(), canvasId: getState().canvasId, type: "plan", title: "", habits: [], goals: [], days: {}, z: topZ() + 1,
    x: at.x - PLAN.width / 2, y: at.y - 110, width: PLAN.width, height: 0, ...toolColor("plan"),
  });
  commit({ [el.id]: el }, { immediate: true });
  select([el.id]);
  useStore.setState({ planId: el.id, tool: "select" });
}

/** Changes a card with habits. `make` gets it as it is now, because the clock can add time meanwhile. */
export function changePlan(id: string, make: (el: PlanElement) => PlanElement) {
  const el = getState().elements[id];
  if (el?.type === "plan" && !el.locked) commit({ [id]: fit(make(el)) }, { immediate: true });
}
