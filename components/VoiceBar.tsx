import { Check, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { formatTime } from "@/lib/paint";
import { stopVoice, useVoice } from "@/lib/voice";

/** Shown while a voice note is recorded, on every canvas. */
export function VoiceBar() {
  const { state, startedAt, levels } = useVoice();
  const [now, setNow] = useState(0);
  const recording = state === "recording";
  useEffect(() => {
    if (!recording) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [recording]);
  if (state === "idle") return null;
  return (
    <div
      role="group"
      aria-label="Voice note"
      className="fixed bottom-[max(68px,calc(env(safe-area-inset-bottom)+60px))] left-1/2 z-30 flex h-[52px] -translate-x-1/2 animate-fade items-center gap-3 rounded-full bg-raised pr-1.5 pl-5 shadow-panel"
    >
      {recording ? (
        <>
          <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-bad" />
          <span role="timer" aria-label="Length" className="w-9 font-medium tabular-nums">
            {formatTime(Math.max(0, now - startedAt) / 1000)}
          </span>
          <span aria-hidden className="flex h-7 items-center gap-[2px] max-[400px]:hidden">
            {levels.map((level, i) => (
              <span key={i} className="w-[3px] rounded-full bg-ink/70" style={{ height: 3 + level * 24 }} />
            ))}
          </span>
        </>
      ) : (
        <span className="text-muted">{state === "asking" ? "Allow the microphone…" : "Saving…"}</span>
      )}
      {state !== "saving" && (
        <button
          type="button"
          aria-label="Discard recording"
          title="Discard"
          onClick={() => stopVoice(false)}
          className="ml-1 grid size-10 place-items-center rounded-full text-muted transition-colors hover:bg-hover hover:text-bad"
        >
          <Trash2 size={17} strokeWidth={1.7} />
        </button>
      )}
      {recording && (
        <button
          type="button"
          onClick={() => stopVoice(true)}
          className="flex h-10 items-center gap-1.5 rounded-full bg-ink pr-4 pl-3.5 font-medium text-on-ink transition-opacity hover:opacity-90"
        >
          <Check size={16} strokeWidth={2} />
          Done
        </button>
      )}
    </div>
  );
}
