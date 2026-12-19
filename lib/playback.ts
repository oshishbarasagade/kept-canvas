/**
 * Decoding many videos at once makes everything lag, so only some play by themselves:
 * the most visible ones, after those the user started.
 */
export const MAX_PLAYING = 8;

type Entry = { id: string; area: number; onHidden: () => void };

/** What the user decided with the play button: when it was started, or 0 for paused. */
const choices = new Map<string, number>();
let clicks = 0;

const videos = new Map<HTMLVideoElement, Entry>();
let observer: IntersectionObserver | null = null;

function play(video: HTMLVideoElement) {
  if (!video.paused) return;
  video.play().catch((error: DOMException) => {
    // Some browsers (e.g. iOS in low power mode) wait for a first touch. Then try again.
    if (error.name !== "NotAllowedError") return;
    window.addEventListener("pointerdown", update, { once: true });
  });
}

function update() {
  // Sound comes first, then the latest choice of the user, then size on screen.
  const rank = ([video, { id, area }]: [HTMLVideoElement, Entry]) =>
    video.muted ? (choices.get(id) ?? 0) * 1e9 + area : Number.MAX_VALUE;
  const visible = [...videos]
    .filter(([, e]) => e.area > 0 && choices.get(e.id) !== 0)
    .sort((a, b) => rank(b) - rank(a));
  const playing = new Set(document.hidden ? [] : visible.slice(0, MAX_PLAYING).map(([v]) => v));
  for (const video of videos.keys()) {
    if (playing.has(video)) play(video);
    else video.pause();
  }
}

function onIntersect(entries: IntersectionObserverEntry[]) {
  for (const { target, isIntersecting, intersectionRect: r } of entries) {
    const entry = videos.get(target as HTMLVideoElement);
    if (!entry) continue;
    const wasVisible = entry.area > 0;
    entry.area = isIntersecting ? r.width * r.height : 0;
    if (wasVisible && !entry.area) entry.onHidden();
  }
  update();
}

/** Plays the video while it is on screen. Returns a function that stops managing it. */
export function managePlayback(id: string, video: HTMLVideoElement, onHidden: () => void) {
  if (!observer) {
    observer = new IntersectionObserver(onIntersect, { threshold: [0, 0.25, 0.5, 0.75, 1] });
    document.addEventListener("visibilitychange", update);
  }
  videos.set(video, { id, area: 0, onHidden });
  observer.observe(video);
  return () => {
    observer?.unobserve(video);
    videos.delete(video);
    video.pause();
    update();
  };
}

/** Starts a video for the user. If too many play, another one makes room. */
export function startVideo(id: string) {
  choices.set(id, ++clicks);
  update();
}

/** Starts or pauses a video, going by what it is really doing. Returns whether it plays now. */
export function toggleVideo(id: string): boolean {
  const paused = [...videos].find(([, e]) => e.id === id)?.[0].paused ?? true;
  if (paused) startVideo(id);
  else {
    choices.set(id, 0);
    update();
  }
  return paused;
}
