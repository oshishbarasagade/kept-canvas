import { dismissToast, useStore } from "@/lib/store";

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-[max(68px,calc(env(safe-area-inset-bottom)+56px))] z-40 flex flex-col items-center gap-2"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          style={{ "--enter-y": "8px" } as React.CSSProperties}
          className="pointer-events-auto flex max-w-[440px] animate-enter items-center gap-1 rounded-[12px] bg-ink py-1 pr-1 pl-4 text-[12.5px] leading-[18px] font-medium text-[#26272c] shadow-panel"
        >
          <span className="py-1.5 pr-3 break-words [overflow-wrap:anywhere]">{t.message}</span>
          {t.action && (
            <button
              type="button"
              className="h-[30px] shrink-0 rounded-[9px] bg-[#26272c] px-3 text-ink transition-colors hover:bg-black"
              onClick={() => {
                dismissToast(t.id);
                t.action?.run();
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
