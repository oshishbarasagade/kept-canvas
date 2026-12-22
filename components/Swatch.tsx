import { useEffect, useRef, useState } from "react";
import { PAPER, swatchOf } from "@/lib/style";
import { type Color, type ColoredType, NOTE_COLORS } from "@/lib/types";
import { ColorPicker } from "./ColorPicker";
import { useLook } from "./useLook";

/** A colour to choose. Its button is a `group`, so that it grows under the pointer. */
export const Swatch = ({ fill, active }: { fill: string; active?: boolean }) => (
  <span
    className={`size-[17px] rounded-full ring-1 transition-transform duration-100 group-hover:scale-110 ${
      active ? "outline-[1.5px] outline-offset-[2.5px] outline-ink ring-transparent" : "ring-tint/20"
    }`}
    style={{ background: fill }}
  />
);

const WHEEL = "conic-gradient(from 90deg, #e5756a, #e0b04f, #7db872, #5fb0b7, #6a8fd8, #b07fd0, #e5756a)";

type Props = {
  /** The kind of item, which decides how the colours look on it. */
  type: ColoredType;
  current: Color;
  role: "button" | "radio";
  onPick: (color: Color) => void;
  /** Called when a choice is final, for example when the pointer is let go. */
  onDone?: () => void;
};

/** The colours of the app, and a picker for any other one. */
export function Colors({ type, current, role, onPick, onDone }: Props) {
  const look = useLook();
  const own = current.startsWith("#");
  const [picking, setPicking] = useState(false);
  // Narrow next to the tools, where it would cover more of the canvas.
  const width = role === "radio" ? "w-6" : "w-[30px]";
  const state = (on: boolean) => (role === "radio" ? { role, "aria-checked": on } : { "aria-pressed": on });
  return (
    <div>
      <div className="flex justify-between" {...(role === "radio" && { role: "radiogroup", "aria-label": `${type} colour` })}>
        {NOTE_COLORS.map((name) => (
          <button
            key={name}
            type="button"
            aria-label={PAPER[name].label}
            {...state(name === current)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setPicking(false);
              onPick(name);
              onDone?.();
            }}
            className={`group grid h-8 ${width} place-items-center rounded-[8px]`}
          >
            <Swatch fill={swatchOf(type, name, look)} active={name === current} />
          </button>
        ))}
        <button
          type="button"
          aria-label="Custom colour"
          aria-expanded={picking}
          {...state(own)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setPicking(!picking)}
          className={`group grid h-8 ${width} place-items-center rounded-[8px]`}
        >
          <Swatch fill={own ? current : WHEEL} active={own || picking} />
        </button>
      </div>
      {picking && <ColorPicker value={own ? current : swatchOf(type, current, look)} onPick={onPick} onDone={onDone} />}
    </div>
  );
}

/** An input that reports every step, and once more when it is let go. */
export function Live({ onDone, ...props }: React.ComponentProps<"input"> & { onDone?: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    // React has no event of its own for this.
    const input = ref.current!;
    const finish = () => done.current?.();
    input.addEventListener("change", finish);
    return () => input.removeEventListener("change", finish);
  }, []);
  return (
    <input
      ref={ref}
      {...props}
      // Arrow keys move the slider here, not the items on the canvas.
      onKeyDown={(event) => event.key.startsWith("Arrow") && event.stopPropagation()}
    />
  );
}
