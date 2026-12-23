import { useState } from "react";
import { hasPictures, pictureOf } from "@/lib/emoji";
import { EMOJI_FONT } from "@/lib/emoji-font";

/** An emoji in the page: a picture, or the one of the system on Apple devices. */
export function EmojiGlyph({ emoji, size }: { emoji: string; size: number }) {
  const [failed, setFailed] = useState(false);
  if (hasPictures && !failed) {
    return (
      <img
        src={pictureOf(emoji)}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className="pointer-events-none"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="pointer-events-none grid place-items-center leading-none"
      style={{ width: size, height: size, fontSize: size * 0.88, fontFamily: EMOJI_FONT }}
    >
      {emoji}
    </span>
  );
}
