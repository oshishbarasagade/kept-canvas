import { Pause, Play, Square } from "lucide-react";
import { HUES } from "@/lib/plan";
import { discardRun, finishRun, openPlan, pauseRun, resumeRun } from "@/lib/plan-clock";
import { elapsedOf } from "@/lib/plan-run";
import { toast } from "@/lib/store";
import { QUIET, SOLID } from "./PlanParts";
import { stopwatch } from "./PlanToday";
import { Popover } from "./Popover";
import { useRunning } from "./useRunning";

/** The habit that is being worked on, always in sight. */
export function WorkClock() {
  const { run, now } = useRunning();
  if (!run) return null;
  const going = run.since !== null;
  const color = HUES[run.hue % HUES.length];
  const time = stopwatch(elapsedOf(run, now));
  const stop = async () => {
    // Too short to have been added.
    const added = elapsedOf(run, Date.now()) >= 30_000;
    if ((await finishRun()) && added) toast(`Your time was added to ${run.name}.`, { label: "Add a note", run: () => void openPlan(run.plan, run.canvas) });
  };
  return (
    <Popover
      label={`Clock, ${run.name}`}
      tip={run.name}
      align="right"
      width={256}
      className="icon-button !flex !w-auto items-center gap-1.5 px-2 !text-ink"
      trigger={
        <>
          <span className={`size-2 rounded-full ${going ? "animate-pulse" : "opacity-40"}`} style={{ background: color }} />
          <span className="text-[calc(12px*var(--text))] font-medium tabular-nums max-[480px]:hidden">{time}</span>
        </>
      }
    >
      {(close) => (
        <div className="p-4">
          <p className="truncate font-semibold">{run.name}</p>
          <p className="text-muted">{going ? "Running" : "Paused"}</p>
          <p role="timer" aria-label="Time worked" className="my-3 text-[calc(32px*var(--text))] leading-none font-semibold tracking-[-0.02em] tabular-nums">{time}</p>
          <div className="flex gap-1.5">
            <button type="button" onClick={going ? pauseRun : resumeRun} className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-chosen font-medium hover:brightness-110">
              {going ? <Pause size={13} fill="currentColor" strokeWidth={0} /> : <Play size={13} fill="currentColor" strokeWidth={0} />} {going ? "Pause" : "Continue"}
            </button>
            <button type="button" onClick={() => void stop()} className={`flex-1 ${SOLID}`}>
              <Square size={11} fill="currentColor" strokeWidth={0} /> Stop
            </button>
          </div>
          <div className="mt-1.5 -mb-1.5 flex justify-between">
            <button type="button" onClick={() => { close(); void openPlan(run.plan, run.canvas); }} className={`-ml-2 ${QUIET}`}>Open the card</button>
            <button type="button" onClick={discardRun} className={`-mr-2 ${QUIET}`}>Throw away</button>
          </div>
        </div>
      )}
    </Popover>
  );
}
