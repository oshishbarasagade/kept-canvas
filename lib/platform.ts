export const isApple = /Mac|iP(hone|ad|od)/.test(navigator.platform);

/** Whether keys pressed here belong to the text and not to the canvas. */
export const isTextField = (target: EventTarget | null) =>
  !!(target as HTMLElement | null)?.closest?.("input:not([type=range], [type=color]), textarea");
