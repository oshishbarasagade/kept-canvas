import { Volume2, VolumeX } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { db } from "@/lib/db";
import { contains, hitTest, intersects, toScreen, visibleWorld } from "@/lib/geometry";
import { managePlayback } from "@/lib/playback";
import { getState, useStore } from "@/lib/store";
import { COLORS, RADIUS } from "@/lib/style";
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
        background: COLORS.tile,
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
      <div className="grid h-full place-items-center text-[13px] text-faint">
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
    const release = managePlayback(video, () => {
      // Sound must not come back on its own when the video returns to the screen.
      if (getState().soundId === id) useStore.setState({ soundId: null });
    });
    return () => {
      positions.set(id, video.currentTime);
      release();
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
      onError={onError}
    />
  );
}

/** Object URL of a stored file. It is released when the element goes away. */
function useAssetUrl(assetId: string) {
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
const INSET = 10;

/** Speaker buttons sit above the canvas, so they keep their size and sharpness at any zoom. */
export function SoundButtons() {
  const ids = useIds(isVideo);
  return ids.map((id) => <SoundButton key={id} id={id} />);
}

const SoundButton = memo(function SoundButton({ id }: { id: string }) {
  const audible = useStore((s) => s.soundId === id);
  const position = useStore(useShallow((s) => buttonPosition(s, id)));
  if (!position) return null;
  const Icon = audible ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      data-ui
      aria-label={audible ? "Mute video" : "Unmute video"}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => useStore.setState({ soundId: audible ? null : id })}
      className={`absolute top-0 left-0 grid place-items-center rounded-full transition-colors duration-150 ${
        audible
          ? "bg-ink text-canvas hover:bg-white"
          : "bg-black/45 text-white/85 hover:bg-black/70 hover:text-white"
      }`}
      style={{
        width: BUTTON,
        height: BUTTON,
        transform: `translate(${position.x}px, ${position.y}px)`,
      }}
    >
      <Icon size={14} strokeWidth={1.8} />
    </button>
  );
});

/** Screen position of the button, or null if the video is off screen, covered or too small. */
function buttonPosition(s: ReturnType<typeof getState>, id: string) {
  const el = s.elements[id];
  if (!el || !intersects(el, visibleWorld(s.viewport, s.screen))) return null;
  const { zoom } = s.viewport;
  if (Math.min(el.width, el.height) * zoom < BUTTON + INSET * 2) return null;
  const offset = (INSET + BUTTON / 2) / zoom;
  const center = { x: el.x + el.width - offset, y: el.y + el.height - offset };
  const covered = Object.values(s.elements).some((o) => o.z > el.z && contains(o, center));
  if (covered || hitTest([el], center) === null) return null;
  const p = toScreen(center, s.viewport);
  return { x: p.x - BUTTON / 2, y: p.y - BUTTON / 2 };
}
