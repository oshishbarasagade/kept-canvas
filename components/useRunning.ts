import { useEffect, useState } from "react";
import { useRun } from "@/lib/plan-run";

/** The work that is going on, and the time, which moves on every `every` milliseconds while it runs. */
export function useRunning(every = 1000) {
  const run = useRun((s) => s.run);
  const [now, setNow] = useState(() => Date.now());
  const since = run?.since ?? null;
  useEffect(() => {
    if (since === null) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, every);
    return () => clearInterval(timer);
  }, [since, every]);
  return { run, now };
}
