import { type LucideIcon, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { db } from "@/lib/db";
import { contains, intersects, toScreen, visibleWorld } from "@/lib/geometry";
import { managePlayback, startVideo, toggleVideo } from "@/lib/playback";
import { getState, useStore } from "@/lib/store";
import { RADIUS, TILE, TILE_TEXT } from "@/lib/style";
import type { CanvasElement } from "@/lib/types";
import { isLive, useIsNear } from "./ElementNodes";

/** Sorted by id, not by height: moving a playing video within the page interrupts it. */
const useIds = (filter: (el: CanvasElement) => boolean) =>
  useStore(
    useShallow((s) =>
      Object.values(s.elements)
        .filter(filter)
        .map((el) => el.id)
        .sort(),
    ),
  );

const isVideo = (el: CanvasElement) => el.type === "video";

export function LiveMediaLayer() {
  const ids = useIds(isLive);
  const { x, y, zoom } = useStore((s) => s.viewport);
  return (
    <div
      className="pointer-events-none absolute top-0 left-0 isolate origin-top-left"
      style={{ transform: `translate(${x}px, ${y}px) scale(${zoom})` }}
    >
      {ids.map((id) => (
        <LiveMedia key={id} id={id} />
      ))}
    </div>
  );
}

const LiveMedia = memo(function LiveMedia({ id }: { id: string }) {
  const el = useStore((s) => s.elements[id]);
  const near = useIsNear(id);
  if (!el || !isLive(el) || !near) return null;
  return (
    <div
      className="absolute top-0 left-0 overflow-hidden"
      style={{
        transform: `translate(${el.x}px, ${el.y}px)`,
        width: el.width,
        height: el.height,
        zIndex: el.z,
        borderRadius: RADIUS,
        background: TILE,
        color: TILE_TEXT,
      }}
    >
      <LiveSource id={id} assetId={el.assetId} type={el.type} />
    </div>
  );
});

function LiveSource(p: { id: string; assetId: string; type: "image" | "video" }) {
  const { url, missing } = useAssetUrl(p.assetId);
  const [broken, setBroken] = useState(false);
  if (missing || broken) {
    return (
      <div className="grid h-full place-items-center text-[calc(13px*var(--text))]">
        {p.type === "video" ? "Video" : "Image"} unavailable
      </div>
    );
  }
  if (!url) return null;
  const onError = () => setBroken(true);
  if (p.type === "video") return <Video id={p.id} url={url} onError={onError} />;
  return <img src={url} alt="" draggable={false} className="size-full" onError={onError} />;
}

/** Where each video was when it was scrolled far away. */
const positions = new Map<string, number>();

function Video({ id, url, onError }: { id: string; url: string; onError: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const audible = useStore((s) => s.soundId === id);

  useEffect(() => {
    const video = ref.current!;
    const resumeAt = positions.get(id);
    if (resumeAt) video.currentTime = resumeAt;
    const release = managePlayback(id, video, () => {
      // Sound must not come back on its own when the video returns to the screen.
      if (getState().soundId === id) useStore.setState({ soundId: null });
    });
    return () => {
      positions.set(id, video.currentTime);
      release();
      setPlaying(id, false);
    };
  }, [id]);

  return (
    <video
      ref={ref}
      data-id={id}
      src={url}
      autoPlay
      loop
      muted={!audible}
      playsInline
      disablePictureInPicture
      preload="auto"
      className="size-full object-fill"
      onPlay={() => setPlaying(id, true)}
      onPause={() => setPlaying(id, false)}
      onError={onError}
    />
  );
}

const setPlaying = (id: string, playing: boolean) =>
  useStore.setState((s) => ({ playing: { ...s.playing, [id]: playing } }));

/** Object URL of a stored file. It is released when the element goes away. */
export function useAssetUrl(assetId: string) {
  const [state, setState] = useState<{ url?: string; missing?: boolean }>({});
  useEffect(() => {
    let url: string | undefined;
    let cancelled = false;
    db.assets.get(assetId).then(
      (asset) => {
        if (cancelled) return;
        if (!asset) return setState({ missing: true });
        url = URL.createObjectURL(asset.blob);
        setState({ url });
      },
      () => !cancelled && setState({ missing: true }),
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [assetId]);
  return state;
}

const BUTTON = 28;
const GAP = 6;
const INSET = 10;

/** Video controls sit above the canvas, so they keep their size and sharpness at any zoom. */
export function VideoControls() {
  const ids = useIds(isVideo);
  return ids.map((id) => <Controls key={id} id={id} />);
}

const Controls = memo(function Controls({ id }: { id: string }) {
  const audible = useStore((s) => s.soundId === id);
  const playing = useStore((s) => !!s.playing[id]);
  const place = useStore(useShallow((s) => controlsPlace(s, id)));
  if (!place) return null;
  return (
    <div
      data-ui
      className="pointer-events-none absolute top-0 left-0"
      style={{ transform: `translate(${place.x}px, ${place.y}px)` }}
    >
      <div className="absolute right-0 bottom-0 flex" style={{ gap: GAP }}>
        <ControlButton
          label={playing ? "Pause video" : "Play video"}
          icon={playing ? Pause : Play}
          filled
          onClick={() => {
            if (!toggleVideo(id) && audible) useStore.setState({ soundId: null });
          }}
        />
        {place.both && (
          <ControlButton
            label={audible ? "Mute video" : "Unmute video"}
            icon={audible ? Volume2 : VolumeX}
            active={audible}
            onClick={() => {
              useStore.setState({ soundId: audible ? null : id });
              // Sound without a picture makes no sense, so this also starts the video.
              if (!audible) startVideo(id);
            }}
          />
        )}
      </div>
    </div>
  );
});

function ControlButton(p: {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  filled?: boolean;
  onClick: () => void;
}) {
  const Icon = p.icon;
  return (
    <button
      type="button"
      aria-label={p.label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={p.onClick}
      className={`pointer-events-auto grid place-items-center rounded-full transition-colors duration-150 ${
        p.active
          ? "bg-[#ecebe7] text-[#202127] hover:bg-white"
          : "bg-black/45 text-white/85 hover:bg-black/70 hover:text-white"
      }`}
      style={{ width: BUTTON, height: BUTTON }}
    >
      <Icon
        size={p.filled ? 12 : 14}
        strokeWidth={p.filled ? 1.5 : 1.8}
        fill={p.filled ? "currentColor" : "none"}
      />
    </button>
  );
}

/** Bottom right corner for the controls, or null if the video is hidden, covered or too small. */
function controlsPlace(s: ReturnType<typeof getState>, id: string) {
  const el = s.elements[id];
  if (!el || !intersects(el, visibleWorld(s.viewport, s.screen))) return null;
  const { zoom } = s.viewport;
  const width = el.width * zoom;
  if (Math.min(width, el.height * zoom) < BUTTON + INSET * 2) return null;
  const offset = (INSET + BUTTON / 2) / zoom;
  const center = { x: el.x + el.width - offset, y: el.y + el.height - offset };
  if (Object.values(s.elements).some((o) => o.z > el.z && contains(o, center))) return null;
  const corner = toScreen({ x: el.x + el.width, y: el.y + el.height }, s.viewport);
  return {
    x: corner.x - INSET,
    y: corner.y - INSET,
    both: width >= BUTTON * 2 + GAP + INSET * 2,
  };
}
