import { type ReactNode, useEffect, useId, useRef, useState } from "react";

type Props = {
  label: string;
  /** Tooltip for icon buttons. */
  tip?: string;
  className: string;
  trigger: ReactNode;
  align: "left" | "right";
  width: number;
  children: (close: () => void) => ReactNode;
};

export function Popover({ label, tip, className, trigger, align, width, children }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    // Capture, because the canvas and the shortcuts also react to these.
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={`has-tip relative ${className}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        {trigger}
        {tip && <TipBelow align={align}>{tip}</TipBelow>}
      </button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label={label}
          style={{ width }}
          className={`absolute top-full z-30 mt-2 max-w-[calc(100vw-24px)] animate-enter rounded-[14px] bg-raised shadow-panel ${
            align === "left" ? "left-0 origin-top-left" : "right-0 origin-top-right"
          }`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export const TipBelow = ({ children, align }: { children: ReactNode; align?: "left" | "right" }) => (
  <span
    aria-hidden
    className={`tip top-full mt-2 ${
      align === "right" ? "right-0" : align === "left" ? "left-0" : "left-1/2 -translate-x-1/2"
    }`}
  >
    {children}
  </span>
);
