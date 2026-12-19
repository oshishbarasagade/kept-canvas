/** Decoding many videos at once is expensive, so only the most visible ones play. */
export const MAX_PLAYING = 8;

type Entry = { area: number; onHidden: () => void };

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
  const rank = ([video, { area }]: [HTMLVideoElement, Entry]) => (video.muted ? area : Infinity);
  const visible = [...videos].filter(([, e]) => e.area > 0).sort((a, b) => rank(b) - rank(a));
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
export function managePlayback(video: HTMLVideoElement, onHidden: () => void) {
  if (!observer) {
    observer = new IntersectionObserver(onIntersect, { threshold: [0, 0.25, 0.5, 0.75, 1] });
    document.addEventListener("visibilitychange", update);
  }
  videos.set(video, { area: 0, onHidden });
  observer.observe(video);
  return () => {
    observer?.unobserve(video);
    videos.delete(video);
    video.pause();
    update();
  };
}
