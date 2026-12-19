import type { ReactNode } from "react";
import { setTheme } from "@/lib/appearance";
import { updateSettings, useStore } from "@/lib/store";
import { FONT_LIST, fontStack } from "@/lib/style";
import { type Appearance, FONTS } from "@/lib/types";

/** Background a custom colour starts with. */
const FIRST_COLOR = "#2b3440";

type ChoiceProps<T> = {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
};

/** A few choices in a row, of which exactly one is active. */
function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 rounded-[9px] bg-well p-0.5">
      {options.map(([option, text]) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={`h-7 rounded-[7px] px-3 font-medium transition-colors ${
            value === option ? "bg-chosen text-ink shadow-chosen" : "text-muted hover:text-ink"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-1 max-sm:py-2">
    <span>{label}</span>
    {children}
  </div>
);

export function AppearancePanel() {
  const { font, fontSize, theme, background, grid, density } = useStore((s) => s.settings);
  const custom = background !== "dark" && background !== "light";
  const set = (patch: Partial<Appearance>) => updateSettings(patch);

  return (
    <section>
      <h3 className="pr-8 font-semibold">Font</h3>
      <div
        role="radiogroup"
        aria-label="Font"
        className="mt-3 mb-2 grid grid-cols-3 gap-1.5 max-[440px]:grid-cols-2"
      >
        {FONTS.map((name) => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={font === name}
            onClick={() => set({ font: name })}
            style={{ fontFamily: fontStack(name) }}
            className={`flex h-[58px] min-w-0 flex-col items-start justify-center rounded-[10px] px-3 text-left ring-1 transition-colors ring-inset ${
              font === name ? "bg-tint/[0.07] ring-ink/70" : "ring-tint/10 hover:bg-hover"
            }`}
          >
            <span className="text-[calc(16px*var(--text))] leading-5 font-medium">Ag</span>
            <span className="mt-0.5 max-w-full truncate text-[calc(11px*var(--text))] leading-4 text-muted">
              {FONT_LIST[name].label}
            </span>
          </button>
        ))}
      </div>
      <Row label="Font size">
        <Choice
          label="Font size"
          value={fontSize}
          options={[
            ["small", "Small"],
            ["medium", "Medium"],
            ["large", "Large"],
          ]}
          onChange={(value) => set({ fontSize: value })}
        />
      </Row>

      <h3 className="mt-3 border-t border-line pt-5 pb-1 font-semibold">Appearance</h3>
      <Row label="Theme">
        <Choice
          label="Theme"
          value={theme}
          options={[
            ["dark", "Dark"],
            ["light", "Light"],
            ["system", "System"],
          ]}
          onChange={setTheme}
        />
      </Row>
      <Row label="Canvas background">
        <div className="flex items-center gap-2">
          {custom && (
            <label
              className="relative size-7 shrink-0 overflow-hidden rounded-[8px] ring-1 ring-tint/20 ring-inset focus-within:outline-2 focus-within:outline-ink"
              style={{ background }}
            >
              <span className="sr-only">Background colour</span>
              <input
                type="color"
                value={background}
                onChange={(event) => set({ background: event.target.value })}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
            </label>
          )}
          <Choice
            label="Canvas background"
            value={custom ? "custom" : background}
            options={[
              ["dark", "Dark"],
              ["light", "Light"],
              ["custom", "Custom"],
            ]}
            onChange={(value) => {
              if (value !== "custom") set({ background: value });
              else if (!custom) set({ background: FIRST_COLOR });
            }}
          />
        </div>
      </Row>
      <Row label="Grid">
        <button
          type="button"
          role="switch"
          aria-checked={grid}
          aria-label="Grid"
          onClick={() => set({ grid: !grid })}
          className={`relative h-[22px] w-[38px] rounded-full transition-colors duration-150 ${
            grid ? "bg-ink" : "bg-tint/[0.18]"
          }`}
        >
          <span
            className={`absolute top-[3px] left-[3px] size-4 rounded-full transition-transform duration-150 ${
              grid ? "translate-x-4 bg-on-ink" : "bg-raised"
            }`}
          />
        </button>
      </Row>
      <Row label="UI density">
        <Choice
          label="Density"
          value={density}
          options={[
            ["compact", "Compact"],
            ["comfortable", "Comfortable"],
          ]}
          onChange={(value) => set({ density: value })}
        />
      </Row>
    </section>
  );
}
