import { Bell, X } from "lucide-react";
import { useMemo, useState } from "react";
import { changePlan } from "@/lib/cards";
import { firstWeekday } from "@/lib/dates";
import { withLight } from "@/lib/plan";
import { EVENING, mayNotify } from "@/lib/plan-clock";
import { elapsedOf, withRun } from "@/lib/plan-run";
import { useStore } from "@/lib/store";
import { PLAN_ALERTS, type PlanAlert, type PlanElement } from "@/lib/types";
import { Dialog } from "./Dialog";
import { PlanGoals } from "./PlanGoals";
import { CHIP, FIELD, Segments, SMALL } from "./PlanParts";
import { PlanStats } from "./PlanStats";
import { PlanToday } from "./PlanToday";
import { useRunning } from "./useRunning";

type View = "today" | "stats" | "goals" | "alerts";

/** Habits with their hours, how they went, and the goals of the year. */
export function PlanDialog({ id }: { id: string }) {
  const el = useStore((s) => s.elements[id]);
  const today = useStore((s) => s.today);
  const { run, now } = useRunning();
  const [view, setView] = useState<View>("today");
  const [title, setTitle] = useState(el?.type === "plan" ? el.title : "");
  /** Null follows the calendar, so that past midnight the new day shows. */
  const [day, setDay] = useState<string | null>(null);
  // Only once a minute, because there can be thousands of boxes to draw.
  const minute = run ? Math.floor(elapsedOf(run, now) / 60_000) : 0;
  const shown = useMemo(() => (el?.type === "plan" ? withRun(el, run, now) : null), [el, run, minute]);
  if (el?.type !== "plan" || !shown) return null;

  // Once, when it is done, so that it is a single undo step.
  const rename = () => title.trim() !== el.title && changePlan(id, (plan) => ({ ...plan, title: title.trim() }));
  const close = () => {
    rename();
    useStore.setState({ planId: null });
  };
  const tab = (next: View) => {
    setView(next);
    setDay(null);
  };
  return (
    <Dialog label="Habits" onClose={close} className="m-auto w-[920px] overflow-hidden">
      <div className="flex h-[min(720px,calc(100dvh-32px))] flex-col">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5 border-b border-line py-3 pr-3.5 pl-5">
          <input
            aria-label="Name" placeholder="Habits" value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} onBlur={rename}
            className="min-w-0 flex-1 bg-transparent text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em] outline-none select-text placeholder:text-ink"
          />
          <Segments
            label="View" value={view} options={[["today", "Today"], ["stats", "Stats"], ["goals", "Goals"]]} onChange={tab}
            className="max-[560px]:order-last max-[560px]:mr-1.5 max-[560px]:w-full"
          />
          <button type="button" aria-label="Reminders" title="Reminders" aria-pressed={view === "alerts"} onClick={() => tab(view === "alerts" ? "today" : "alerts")} className="icon-button ml-1 aria-pressed:bg-chosen aria-pressed:text-ink">
            <Bell size={16} strokeWidth={1.7} />
          </button>
          <button type="button" aria-label="Close" onClick={close} className="icon-button"><X size={16} strokeWidth={1.8} /></button>
        </div>
        <div key={view} data-focus tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto outline-none">
          {view === "today" && <PlanToday el={el} shown={shown} run={run} now={now} day={day ?? today} today={today} onDay={(next) => setDay(next === today ? null : next)} />}
          {view === "stats" && (
            <PlanStats
              el={shown} today={today}
              onEdit={(chosen) => {
                setView("today");
                setDay(chosen === today ? null : chosen);
              }}
            />
          )}
          {view === "goals" && <PlanGoals el={el} shown={shown} today={today} />}
          {view === "alerts" && <Alerts el={el} today={today} />}
        </div>
      </div>
    </Dialog>
  );
}

const ALERTS: Record<PlanAlert, [name: string, about: string]> = {
  done: ["Hours reached", "When the clock reaches the hours of the day"],
  rest: ["Breaks", "After 50 minutes of work without one"],
  start: ["Time to start", "At the time you set for a habit"],
  evening: ["Evening summary", "What is still open today"],
  long: ["Forgotten clock", "When it has been running for 5 hours"],
};

function Alerts({ el, today }: { el: PlanElement; today: string }) {
  const [permission, setPermission] = useState(() => ("Notification" in window ? Notification.permission : "denied"));
  const start = firstWeekday();
  return (
    <div className="mx-auto max-w-[560px] p-5">
      {permission !== "granted" && (
        <div className="mb-4 flex items-center gap-3 rounded-[14px] bg-well p-4">
          <p className="flex-1 text-muted">
            {permission === "denied" ? "Your browser blocks notifications of Kept, so these messages only show inside the app." : "Allow notifications to see these messages while you work in another window."}
          </p>
          {permission === "default" && (
            <button type="button" onClick={() => void Notification.requestPermission().then(setPermission)} className="h-9 rounded-[10px] bg-ink px-4 font-medium text-on-ink hover:opacity-90">Allow</button>
          )}
        </div>
      )}
      <ul className="divide-y divide-line rounded-[14px] bg-well px-4">
        {PLAN_ALERTS.map((alert) => {
          const on = !el.quiet?.includes(alert);
          const [name, about] = ALERTS[alert];
          return (
            <li key={alert} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{name}</p>
                <p className={`text-muted ${SMALL}`}>{about}</p>
              </div>
              {alert === "evening" && on && (
                <input
                  type="time" aria-label="Time of the evening summary" value={el.evening ?? EVENING}
                  onChange={(event) => event.target.value && changePlan(el.id, (plan) => ({ ...plan, evening: event.target.value }))} className={`w-[118px] ${FIELD}`}
                />
              )}
              <button
                type="button" role="switch" aria-checked={on} aria-label={name}
                onClick={() => {
                  if (!on) mayNotify();
                  changePlan(el.id, (plan) => ({ ...plan, quiet: on ? [...(plan.quiet ?? []), alert] : plan.quiet?.filter((one) => one !== alert) }));
                }}
                className="relative h-6 w-10 shrink-0 rounded-full bg-tint/[0.14] transition-colors aria-checked:bg-good"
              >
                <span className={`absolute top-[3px] left-[3px] size-[18px] rounded-full bg-white shadow-sm transition-transform ${on ? "translate-x-4" : ""}`} />
              </button>
            </li>
          );
        })}
      </ul>
      <p className={`mt-2.5 px-1 text-faint ${SMALL}`}>Messages come while Kept is open, also in the background or minimised.</p>

      <h3 className="mt-6 font-semibold">Days that are usually busy</h3>
      <p className="mt-0.5 text-muted">They start with the smaller hours. You can still change each day.</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {Array.from({ length: 7 }, (_, i) => (start + i) % 7).map((weekday) => {
          const on = !!el.light?.includes(weekday);
          // The 1st of August 2027 is a Sunday.
          const name = new Date(2027, 7, 1 + weekday, 12).toLocaleDateString(undefined, { weekday: "short" });
          return (
            <button
              key={weekday} type="button" aria-pressed={on} className={CHIP}
              onClick={() => changePlan(el.id, (plan) => withLight(plan, on ? (plan.light ?? []).filter((one) => one !== weekday) : [...(plan.light ?? []), weekday], today))}
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
