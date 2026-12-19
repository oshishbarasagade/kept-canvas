import { useState } from "react";

/** Saves while typing. An empty field stands for the default name. */
export function NameField(p: {
  value: string;
  fallback: string;
  label?: string;
  focus?: boolean;
  onChange: (name: string) => void;
  onDone?: () => void;
}) {
  const [draft, setDraft] = useState(p.value);
  return (
    <input
      value={draft}
      maxLength={60}
      spellCheck={false}
      aria-label={p.label}
      autoFocus={p.focus}
      onFocus={(event) => event.target.select()}
      onChange={(event) => {
        setDraft(event.target.value);
        p.onChange(event.target.value.trim() || p.fallback);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      onBlur={() => {
        setDraft(p.value);
        p.onDone?.();
      }}
      className="h-8 w-full rounded-[8px] bg-well px-2.5 text-[calc(13px*var(--text))] ring-1 ring-tint/[0.07] transition-shadow outline-none ring-inset select-text focus:ring-tint/30"
    />
  );
}
