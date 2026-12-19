import { db } from "./db";
import { getState, toast, useStore } from "./store";
import type { AudioElement } from "./types";

/** One player for all cards, so that only one of them sounds at a time. */
let player: HTMLAudioElement | null = null;
let url = "";

const report = () => {
  if (!player) return;
  const { currentTime: time, paused, duration } = player;
  useStore.setState((s) =>
    s.audio
      ? {
          audio: {
            id: s.audio.id,
            time,
            playing: !paused,
            duration: Number.isFinite(duration) ? duration : s.audio.duration,
          },
        }
      : s,
  );
};

export function stopAudio() {
  player?.pause();
  player = null;
  if (url) URL.revokeObjectURL(url);
  url = "";
  if (getState().audio) useStore.setState({ audio: null });
}

async function load(el: AudioElement): Promise<HTMLAudioElement | null> {
  if (player && getState().audio?.id === el.id) return player;
  stopAudio();
  useStore.setState({ audio: { id: el.id, playing: false, time: 0, duration: el.duration } });
  const asset = await db.assets.get(el.assetId);
  // Another card was started meanwhile.
  if (getState().audio?.id !== el.id) return null;
  if (!asset) {
    stopAudio();
    toast(`“${el.name}” can’t be found.`);
    return null;
  }
  url = URL.createObjectURL(asset.blob);
  player = new Audio(url);
  for (const event of ["timeupdate", "play", "pause", "durationchange", "ended"]) {
    player.addEventListener(event, report);
  }
  return player;
}

export async function toggleAudio(el: AudioElement) {
  const audio = await load(el);
  if (!audio) return;
  if (!audio.paused) return audio.pause();
  try {
    await audio.play();
  } catch (error) {
    if ((error as DOMException).name !== "AbortError") toast(`“${el.name}” can’t be played.`);
  }
}

/** Jumps to a part of the file between 0 and 1. */
export async function seekAudio(el: AudioElement, part: number) {
  const audio = await load(el);
  if (!audio) return;
  if (audio.readyState < 1) {
    await new Promise((resolve) => audio.addEventListener("loadedmetadata", resolve, { once: true }));
  }
  const length = Number.isFinite(audio.duration) ? audio.duration : el.duration;
  audio.currentTime = length * part;
  report();
}

/** Silences a card that was deleted, or that is on a canvas no longer open. */
useStore.subscribe((s, before) => {
  if (s.audio && s.elements !== before.elements && !s.elements[s.audio.id]) stopAudio();
});
