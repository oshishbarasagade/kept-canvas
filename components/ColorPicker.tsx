import { Pipette } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useState } from "react";
import { type Hsv, parseHex, toHex, toHsv } from "@/lib/color";
import { clamp } from "@/lib/geometry";
import type { Color } from "@/lib/types";
import { Live } from "./Swatch";

/** Only in Chrome and Edge on computers. */
type EyeDropperWindow = Window & { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } };

const HUES = "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)";
const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

type Props = { value: string; onPick: (color: Color) => void; onDone?: () => void };

export function ColorPicker({ value, onPick, onDone }: Props) {
  const start = parseHex(value) ?? "#e0a04f";
  const [hsv, setHsv] = useState(() => toHsv(start));
  const [text, setText] = useState<string | null>(null);
  const [shown, setShown] = useState(start);
  // Changed from outside, for example by undo. The hue is kept otherwise: grey and black have none.
  if (start !== shown) {
    setShown(start);
    if (start !== toHex(hsv)) setHsv(toHsv(start));
  }

  function pick(next: Hsv) {
    setHsv(next);
    setText(null);
    onPick(toHex(next));
  }

  function pickHex(text: string) {
    const hex = parseHex(text);
    if (!hex) return;
    setHsv(toHsv(hex));
    onPick(hex);
  }

  function pickAt(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    pick({
      h: hsv.h,
      s: clamp((event.clientX - box.left) / box.width, 0, 1),
      v: 1 - clamp((event.clientY - box.top) / box.height, 0, 1),
    });
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    pick({ h: hsv.h, s: clamp(hsv.s + step[0] * 0.02, 0, 1), v: clamp(hsv.v + step[1] * 0.02, 0, 1) });
  }

  const { EyeDropper } = window as EyeDropperWindow;
  const hex = toHex(hsv);
  return (
    <div role="group" aria-label="Colour picker" className="flex animate-fade flex-col gap-2.5 px-1 pt-1.5 pb-1">
      <div
        role="slider"
        aria-label="Shade"
        aria-valuenow={Math.round(hsv.v * 100)}
        aria-valuetext={hex}
        tabIndex={0}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          pickAt(event);
        }}
        onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && pickAt(event)}
        onPointerUp={onDone}
        onPointerCancel={onDone}
        onKeyDown={onKeyDown}
        onKeyUp={onDone}
        className="relative h-[116px] cursor-crosshair touch-none rounded-[10px] ring-1 ring-tint/10 ring-inset"
        style={{
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${hsv.h} 100% 50%)`,
        }}
      >
        <span
          className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.35),0_1px_4px_rgb(0_0_0/0.4)]"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }}
        />
      </div>
      <Live
        type="range"
        aria-label="Hue"
        min={0}
        max={359}
        value={Math.round(hsv.h)}
        onChange={(event) => pick({ ...hsv, h: event.target.valueAsNumber })}
        onDone={onDone}
        className="hue"
        style={{ background: HUES }}
      />
      <div className="flex items-center gap-1.5">
        <input
          aria-label="Colour code"
          value={text ?? hex}
          maxLength={7}
          spellCheck={false}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            setText(event.target.value);
            pickHex(event.target.value);
          }}
          onBlur={() => {
            setText(null);
            onDone?.();
          }}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          className="h-8 w-0 min-w-0 flex-1 rounded-[8px] bg-well px-2.5 uppercase ring-1 ring-tint/[0.09] outline-none ring-inset select-text tabular-nums focus:ring-tint/30"
        />
        {EyeDropper && (
          <button
            type="button"
            aria-label="Pick from the screen"
            onClick={() =>
              void new EyeDropper().open().then(
                ({ sRGBHex }) => {
                  pickHex(sRGBHex);
                  onDone?.();
                },
                () => {}, // Cancelled.
              )
            }
            className="icon-button bg-well"
          >
            <Pipette size={15} strokeWidth={1.7} />
          </button>
        )}
      </div>
    </div>
  );
}
