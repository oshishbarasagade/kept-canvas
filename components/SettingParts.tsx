import type { ReactNode } from "react";

/** A choice that shows what it does. */
export const OPTION =
  "relative rounded-[14px] bg-tint/[0.04] text-left ring-1 ring-tint/[0.08] transition-[background-color,box-shadow] ring-inset hover:bg-tint/[0.08] aria-checked:bg-tint/[0.08] aria-checked:ring-2 aria-checked:ring-ink/80";

/** Settings that belong together, with `card` in one panel. */
export const Group = ({ title, about, card, children }: { title: string; about?: ReactNode; card?: boolean; children: ReactNode }) => (
  <section className="not-first:mt-7">
    <h4 className="font-semibold">{title}</h4>
    {about && <p className="mt-0.5 leading-[19px] text-muted">{about}</p>}
    <div className={`mt-2.5 ${card ? "divide-y divide-line rounded-[16px] bg-tint/[0.04] px-4 ring-1 ring-tint/[0.06] ring-inset" : ""}`}>{children}</div>
  </section>
);

export const Setting = ({ name, about, children }: { name: ReactNode; about?: ReactNode; children: ReactNode }) => (
  <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3">
    <div className="min-w-0 flex-1 basis-[180px]">
      <p className="font-medium">{name}</p>
      {about && <p className="mt-0.5 text-[calc(12px*var(--text))] leading-[17px] text-muted">{about}</p>}
    </div>
    {children}
  </div>
);
