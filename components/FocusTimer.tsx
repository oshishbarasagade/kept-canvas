import { Pause, Play, RotateCcw, SkipForward, Timer, Volume2, VolumeX } from "lucide-react";
import { useEffect, useState } from "react";
import { leftOf, LENGTHS, pauseFocus, resetFocus, skipPhase, startFocus, toggleSound, useFocus, watchFocus } from "@/lib/focus";
import { Popover } from "./Popover";

const RADIUS = 70;
const ROUND = 2 * Math.PI * RADIUS;

const format = (milliseconds: number) => {
  const seconds = Math.ceil(milliseconds / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

/** 25 minutes of work and 5 minutes of rest. The time that is left also shows in the bar. */
export function FocusTimer() {
  const focus = useFocus();
  const [now, setNow] = useState(() => Date.now());
  const { phase, endsAt, done, day, sound } = focus;
  const running = endsAt !== null;
  useEffect(watchFocus, []);
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [running]);

  const left = leftOf(focus, Math.max(now, 0));
  const started = running || left < LENGTHS[phase];
  const name = phase === "focus" ? "Focus" : "Break";
  const today = day === new Date().toDateString() ? done : 0;
  const color = phase === "focus" ? "var(--color-bad)" : "var(--color-good)";

  return (
    <Popover
      label="Focus timer"
      tip="Focus timer"
      align="right"
      width={248}
      className={running ? "icon-button !flex !w-auto items-center gap-1.5 px-2 !text-ink" : "icon-button"}
      trigger={
        <>
          <Timer size={16.5} strokeWidth={1.6} style={running ? { color } : undefined} />
          {running && <span className="text-[calc(12px*var(--text))] font-medium tabular-nums max-[430px]:hidden">{format(left)}</span>}
        </>
      }
    >
      {() => (
        <div className="flex flex-col items-center p-4">
          <div className="flex w-full items-center justify-between">
            <span className="font-semibold">{name}</span>
            <button
              type="button"
              aria-label="Sound"
              aria-pressed={sound}
              title={sound ? "Sound on" : "Sound off"}
              onClick={toggleSound}
              className="icon-button !size-7"
            >
              {sound ? <Volume2 size={15} strokeWidth={1.7} /> : <VolumeX size={15} strokeWidth={1.7} />}
            </button>
          </div>
          <div className="relative mt-2 grid size-[156px] place-items-center">
            <svg viewBox="0 0 156 156" className="absolute inset-0 -rotate-90" aria-hidden>
              <circle cx="78" cy="78" r={RADIUS} fill="none" strokeWidth="6" className="stroke-tint/[0.08]" />
              <circle
                cx="78"
                cy="78"
                r={RADIUS}
                fill="none"
                strokeWidth="6"
                strokeLinecap="round"
                stroke={color}
                strokeDasharray={ROUND}
                strokeDashoffset={ROUND * (1 - Math.min(1, left / LENGTHS[phase]))}
              />
            </svg>
            <div className="text-center">
              <div role="timer" aria-label="Time left" className="text-[calc(34px*var(--text))] leading-none font-semibold tracking-[-0.02em] tabular-nums">
                {format(left)}
              </div>
              <div className="mt-1.5 text-[calc(11.5px*var(--text))] text-muted">
                {phase === "focus" ? "then 5 min break" : "then 25 min focus"}
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2">
            <button type="button" aria-label="Start again" title="Start again" disabled={!started && phase === "focus"} onClick={resetFocus} className="icon-button !size-10 !rounded-full">
              <RotateCcw size={16} strokeWidth={1.7} />
            </button>
            <button
              type="button"
              onClick={running ? pauseFocus : startFocus}
              className="flex h-10 w-[112px] items-center justify-center gap-2 rounded-full bg-ink font-medium text-on-ink transition-opacity hover:opacity-90"
            >
              {running ? <Pause size={15} fill="currentColor" strokeWidth={0} /> : <Play size={14} fill="currentColor" strokeWidth={0} />}
              {running ? "Pause" : started ? "Continue" : "Start"}
            </button>
            <button type="button" aria-label={phase === "focus" ? "Skip to the break" : "Skip the break"} title="Skip" onClick={skipPhase} className="icon-button !size-10 !rounded-full">
              <SkipForward size={16} strokeWidth={1.7} />
            </button>
          </div>
          <p className="mt-3 text-[calc(11.5px*var(--text))] text-muted">
            {today ? `${today} ${today === 1 ? "round" : "rounds"} done today` : "No rounds done yet today"}
          </p>
        </div>
      )}
    </Popover>
  );
}
