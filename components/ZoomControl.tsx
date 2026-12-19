import { Maximize, Minus, Plus } from "lucide-react";
import { MAX_ZOOM, MIN_ZOOM } from "@/lib/geometry";
import { resetZoom, useStore, zoomStep, zoomToFit } from "@/lib/store";

export function ZoomControl() {
  const zoom = useStore((s) => s.viewport.zoom);
  const isEmpty = useStore((s) => Object.keys(s.elements).length === 0);
  const button = "icon-button !h-7 !w-7 !rounded-[7px]";
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();
  return (
    <div
      role="group"
      aria-label="Zoom"
      className="fixed right-[max(14px,env(safe-area-inset-right))] bottom-[max(14px,env(safe-area-inset-bottom))] z-20 flex items-center rounded-[11px] bg-surface p-1 shadow-float"
    >
      <button
        type="button"
        aria-label="Zoom out"
        className={button}
        disabled={zoom <= MIN_ZOOM * 1.01}
        onMouseDown={keepFocus}
        onClick={() => zoomStep(-1)}
      >
        <Minus size={14} strokeWidth={1.8} />
      </button>
      <button
        type="button"
        aria-label="Reset zoom to 100%"
        className="has-tip relative h-7 w-[52px] rounded-[7px] text-center text-[calc(11.5px*var(--text))] font-medium text-muted tabular-nums transition-colors hover:text-ink"
        onMouseDown={keepFocus}
        onClick={resetZoom}
      >
        {Math.round(zoom * 100)}%
        <span className="tip right-1/2 bottom-full mb-3 translate-x-1/2" aria-hidden>
          Reset zoom
        </span>
      </button>
      <button
        type="button"
        aria-label="Zoom in"
        className={button}
        disabled={zoom >= MAX_ZOOM * 0.99}
        onMouseDown={keepFocus}
        onClick={() => zoomStep(1)}
      >
        <Plus size={14} strokeWidth={1.8} />
      </button>
      <button
        type="button"
        aria-label="Fit to screen"
        className={`${button} has-tip relative ml-0.5`}
        disabled={isEmpty}
        onMouseDown={keepFocus}
        onClick={zoomToFit}
      >
        <Maximize size={13} strokeWidth={1.8} />
        <span className="tip right-0 bottom-full mb-3" aria-hidden>
          Fit to screen <kbd>Shift 1</kbd>
        </span>
      </button>
    </div>
  );
}
