import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { type Look, lookOf } from "@/lib/style";

/** Colours and font for drawing items, updated when the settings change. */
export function useLook(): Look {
  const background = useStore((s) => s.settings.background);
  const fontSize = useStore((s) => s.settings.fontSize);
  const font = useStore((s) => s.shownFont);
  const today = useStore((s) => s.today);
  return useMemo(() => lookOf({ background, fontSize }, font, today), [background, fontSize, font, today]);
}
