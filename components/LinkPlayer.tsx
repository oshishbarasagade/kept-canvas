import { toScreen } from "@/lib/geometry";
import { linkPicture } from "@/lib/paint";
import { useStore } from "@/lib/store";
import { playerOf } from "@/lib/url";

/** Plays the video of a link in place of its picture. Only one at a time, and only after a click. */
export function LinkPlayer() {
  const el = useStore((s) => (s.playerId ? s.elements[s.playerId] : undefined));
  const viewport = useStore((s) => s.viewport);
  const moving = useStore((s) => s.moving);
  const box = el && linkPicture(el);
  const src = el?.type === "link" && playerOf(el.url);
  if (!el || !box || !src) return null;
  const at = toScreen(box, viewport);
  return (
    <div
      data-ui
      className="absolute top-0 left-0 overflow-hidden bg-black"
      style={{
        transform: `translate(${at.x}px, ${at.y}px)`,
        width: box.width * viewport.zoom,
        height: box.height * viewport.zoom,
        borderRadius: box.cornerRadius.map((r) => `${r * viewport.zoom}px`).join(" "),
      }}
    >
      <iframe
        key={src}
        src={src}
        title={el.type === "link" ? el.title || el.preview?.title || "Video" : "Video"}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        // The players refuse to work when they can't see which site they are on.
        referrerPolicy="strict-origin-when-cross-origin"
        className={`size-full border-0 ${moving ? "pointer-events-none" : ""}`}
      />
    </div>
  );
}
