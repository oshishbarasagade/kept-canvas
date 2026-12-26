import { useEffect, useRef } from "react";
import { endStyle, styleSelection } from "@/lib/actions";
import { fit } from "@/lib/measure";
import { withTextSize } from "@/lib/resize";
import { FILL } from "@/lib/style";
import {
  type ArrowElement,
  type CanvasElement,
  type DrawElement,
  type FrameElement,
  isColored,
  NOTE_SCALE,
  type ShapeElement,
} from "@/lib/types";
import { Colors, Live } from "./Swatch";
import { useOnScreen } from "./useOnScreen";

const hasLine = (el: CanvasElement): el is ShapeElement | ArrowElement | DrawElement =>
  el.type === "shape" || el.type === "arrow" || el.type === "draw";
const hasFill = (el: CanvasElement): el is ShapeElement | FrameElement => el.type === "shape" || el.type === "frame";
/** Videos and animations play in the page behind the canvas, where nothing could show through. */
const canFade = (el: CanvasElement) => el.type !== "video" && !(el.type === "image" && el.animated);

export const canStyle = (el: CanvasElement) => isColored(el) || canFade(el);

const MAX_LINE = 40;
const percent = (value: number) => Math.round(value * 100);

/** Colour, line and transparency of the selected items. */
export function StylePanel({ els }: { els: CanvasElement[] }) {
  const colored = els.find(isColored);
  const note = els.find((el) => el.type === "note");
  const lined = els.find(hasLine);
  const filled = els.find(hasFill);
  const faded = els.find(canFade);
  const ref = useRef<HTMLDivElement>(null);
  useOnScreen(ref);
  useEffect(() => endStyle, []);

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Style"
      className="absolute top-8 left-full ml-3 flex w-[232px] animate-fade flex-col gap-0.5 rounded-[14px] bg-surface p-2 shadow-float"
    >
      {colored && (
        <Colors
          type={colored.type}
          current={colored.color ?? "paper"}
          role="button"
          onPick={(color) => styleSelection((el) => (isColored(el) ? { ...el, color } : el))}
          onDone={endStyle}
        />
      )}
      {note && (
        <Slider
          label="Text"
          min={percent(NOTE_SCALE.min)}
          max={Math.max(500, percent(note.size ?? 1))}
          unit="%"
          value={percent(note.size ?? 1)}
          onChange={(value) => styleSelection((el) => (el.type === "note" ? fit(withTextSize(el, value / 100)) : el))}
        />
      )}
      {lined && (
        <Slider
          label="Line"
          min={1}
          max={Math.max(MAX_LINE, Math.ceil(lined.stroke ?? 2))}
          value={Math.round(lined.stroke ?? 2)}
          onChange={(stroke) => styleSelection((el) => (hasLine(el) ? { ...el, stroke } : el))}
        />
      )}
      {filled && (
        <Slider
          label="Fill"
          min={0}
          max={100}
          unit="%"
          value={percent(filled.fill ?? (filled.type === "shape" ? FILL.shape : filled.color ? FILL.frame : 0.03))}
          onChange={(value) => styleSelection((el) => (hasFill(el) ? { ...el, fill: value / 100 } : el))}
        />
      )}
      {faded && (
        <Slider
          label="Opacity"
          min={5}
          max={100}
          unit="%"
          value={percent(faded.opacity ?? 1)}
          onChange={(value) =>
            styleSelection((el) => {
              if (!canFade(el)) return el;
              const { opacity: _, ...rest } = el;
              return (value < 100 ? { ...rest, opacity: value / 100 } : rest) as CanvasElement;
            })
          }
        />
      )}
    </div>
  );
}

type SliderProps = {
  label: string;
  min: number;
  max: number;
  value: number;
  unit?: string;
  onChange: (value: number) => void;
};

const Slider = ({ label, min, max, value, unit = "", onChange }: SliderProps) => (
  <label className="flex h-8 items-center gap-2.5 px-1.5 text-muted">
    <span className="w-[46px]">{label}</span>
    <Live
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(event) => onChange(event.target.valueAsNumber)}
      onDone={endStyle}
      className="h-1 w-[98px] flex-1 cursor-pointer accent-ink"
    />
    <span className="w-9 text-right text-ink tabular-nums">
      {value}
      {unit}
    </span>
  </label>
);
