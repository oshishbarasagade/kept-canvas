import { type RefObject, useLayoutEffect } from "react";

/** Moves a panel up or down when it would leave the window, also when it grows later. */
export function useOnScreen(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current!;
    const place = () => {
      el.style.marginTop = "";
      const { top, bottom } = el.getBoundingClientRect();
      const up = Math.min(0, innerHeight - 8 - bottom);
      // Too high for the window: then rather the start than the end.
      const shift = Math.max(up, 8 - top);
      if (shift) el.style.marginTop = `${shift}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [ref]);
}
