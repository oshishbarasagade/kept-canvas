import { create } from "zustand";
import { notify } from "./reminders";
import { toast } from "./store";

/** Work and rest in turn. Lives beside the workspace, so it goes on when the canvas changes. */
export const LENGTHS = { focus: 25 * 60_000, break: 5 * 60_000 };
export type Phase = keyof typeof LENGTHS;
type Focus = {
  phase: Phase;
  /** When the phase ends, or null while the timer stands still. */
  endsAt: number | null;
  /** Milliseconds that are left while it stands still. */
  left: number;
  /** Finished rounds of work today. */
  done: number;
  day: string;
  sound: boolean;
};

const KEY = "kept-focus";
const START: Focus = { phase: "focus", endsAt: null, left: LENGTHS.focus, done: 0, day: "", sound: true };

function load(): Focus {
  try {
    const saved = { ...START, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Focus>) };
    const valid = saved.phase in LENGTHS && Number.isFinite(saved.left) && (saved.endsAt === null || Number.isFinite(saved.endsAt));
    return valid ? saved : START;
  } catch {
    return START;
  }
}

export const useFocus = create<Focus>()(() => (typeof localStorage === "undefined" ? START : load()));

function change(patch: Partial<Focus>) {
  useFocus.setState(patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(useFocus.getState()));
  } catch {
    // It then only lasts until the page is closed.
  }
}

export const leftOf = ({ endsAt, left }: Pick<Focus, "endsAt" | "left">, now = Date.now()) =>
  endsAt === null ? left : Math.max(0, endsAt - now);

let sound: AudioContext | null = null;

/** Browsers only allow sound right after a click. */
export function allowSound() {
  sound ??= new AudioContext();
  void sound.resume();
}

/** Two soft tones. */
export function chime() {
  if (!sound || !useFocus.getState().sound) return;
  for (const [i, pitch] of [660, 880].entries()) {
    const tone = sound.createOscillator();
    const volume = sound.createGain();
    const at = sound.currentTime + i * 0.28;
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.16, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.9);
    tone.connect(volume).connect(sound.destination);
    tone.start(at);
    tone.stop(at + 1);
  }
}

export function startFocus() {
  const state = useFocus.getState();
  change({ endsAt: Date.now() + (state.left || LENGTHS[state.phase]) });
  // Browsers only allow both of these right after a click.
  allowSound();
  if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
}
export const pauseFocus = () => change({ endsAt: null, left: leftOf(useFocus.getState()) });
export const resetFocus = () => change({ phase: "focus", endsAt: null, left: LENGTHS.focus });
export const toggleSound = () => change({ sound: !useFocus.getState().sound });
export function skipPhase() {
  const { phase, endsAt } = useFocus.getState();
  const next: Phase = phase === "focus" ? "break" : "focus";
  change({ phase: next, left: LENGTHS[next], endsAt: endsAt === null ? null : Date.now() + LENGTHS[next] });
}

/** Moves on when the time is over. The break starts by itself, the next round of work does not. */
function check() {
  const { phase, endsAt, done, day } = useFocus.getState();
  const now = Date.now();
  if (endsAt === null || now < endsAt) return;
  const say = (title: string, body: string) => {
    toast(`${title} ${body}`, undefined, { duration: 30_000 });
    void notify(title, body, () => {});
    chime();
  };
  if (phase === "break") {
    change({ phase: "focus", endsAt: null, left: LENGTHS.focus });
    return say("The break is over.", "Start the next round when you are ready.");
  }
  const today = new Date().toDateString();
  const round = { done: (day === today ? done : 0) + 1, day: today };
  const breakEnd = endsAt + LENGTHS.break;
  // Kept was closed meanwhile, also during the break.
  if (now >= breakEnd) return change({ ...round, phase: "focus", endsAt: null, left: LENGTHS.focus });
  change({ ...round, phase: "break", endsAt: breakEnd, left: LENGTHS.break });
  say("Well done.", "Time for a break of 5 minutes.");
}

export function watchFocus() {
  check();
  const timer = setInterval(check, 1000);
  return () => clearInterval(timer);
}
