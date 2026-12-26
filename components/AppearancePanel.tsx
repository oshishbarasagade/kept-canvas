import { Check } from "lucide-react";
import { setTheme } from "@/lib/appearance";
import { updateSettings, useStore } from "@/lib/store";
import { FONT_LIST, fontStack } from "@/lib/style";
import { type Appearance, FONTS } from "@/lib/types";
import { Switch } from "./Fields";
import { Segments } from "./PlanParts";
import { Group, OPTION, Setting } from "./SettingParts";

/** Background a custom colour starts with. */
const FIRST_COLOR = "#2b3440";
const THEMES = [["dark", "Dark"], ["light", "Light"], ["system", "System"]] as const;

const Mark = ({ className = "" }: { className?: string }) => (
  <span aria-hidden className={`absolute top-2 right-2 grid size-[18px] place-items-center rounded-full bg-ink text-on-ink ${className}`}><Check size={11} strokeWidth={3} /></span>
);

/** The app in small. */
const Scene = ({ light, className = "" }: { light?: boolean; className?: string }) => (
  <span aria-hidden className={`absolute inset-0 ${className}`} style={{ background: light ? "#f2f1ed" : "#1b1c21" }}>
    <span className="absolute inset-x-0 top-0 h-2.5" style={{ background: light ? "#ffffff" : "#2c2d34" }} />
    <span className="absolute top-5 left-[14%] h-6 w-[32%] rounded-[4px]" style={{ background: light ? "#ffffff" : "#ecebe7" }} />
    <span className="absolute top-8 left-[54%] h-6 w-[30%] rounded-[4px]" style={{ background: light ? "#cfe0f5" : "#3d4a5e" }} />
  </span>
);

export function AppearancePanel() {
  const { font, fontSize, theme, background, grid, density } = useStore((s) => s.settings);
  const custom = background !== "dark" && background !== "light";
  const set = (patch: Partial<Appearance>) => updateSettings(patch);

  return (
    <>
      <Group title="Theme">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2.5">
          {THEMES.map(([value, name]) => (
            <button key={value} type="button" role="radio" aria-checked={theme === value} aria-label={name} onClick={() => setTheme(value)} className={`${OPTION} p-1.5`}>
              <span className="relative block h-[72px] overflow-hidden rounded-[9px] ring-1 ring-tint/10">
                <Scene light={value === "light"} />
                {value === "system" && <Scene light className="[clip-path:polygon(100%_0,100%_100%,0_100%)]" />}
              </span>
              <span className="block px-2 pt-2 pb-1 font-medium">{name}</span>
              {theme === value && <Mark className="!top-auto bottom-2" />}
            </button>
          ))}
        </div>
      </Group>

      <Group title="Font">
        <div role="radiogroup" aria-label="Font" className="grid grid-cols-3 gap-2.5 max-[440px]:grid-cols-2">
          {FONTS.map((name) => (
            <button
              key={name} type="button" role="radio" aria-checked={font === name} onClick={() => set({ font: name })} style={{ fontFamily: fontStack(name) }}
              className={`${OPTION} flex min-w-0 flex-col px-3.5 py-3`}
            >
              <span className="text-[calc(22px*var(--text))] leading-7 font-semibold tracking-[-0.02em]">Ag</span>
              <span className="mt-1 max-w-full truncate text-[calc(11.5px*var(--text))] leading-4 text-muted">{FONT_LIST[name].label}</span>
              {font === name && <Mark />}
            </button>
          ))}
        </div>
      </Group>

      <Group title="Size" card>
        <Setting name="Font size" about="Text of the app and of your notes">
          <Segments label="Font size" value={fontSize} options={[["small", "Small"], ["medium", "Medium"], ["large", "Large"]]} onChange={(value) => set({ fontSize: value })} />
        </Setting>
        <Setting name="UI density" about="Room around buttons and tools">
          <Segments label="Density" value={density} options={[["compact", "Compact"], ["comfortable", "Comfortable"]]} onChange={(value) => set({ density: value })} />
        </Setting>
      </Group>

      <Group title="Canvas" card>
        <Setting name="Background">
          <div className="flex items-center gap-2">
            {custom && (
              <label
                className="relative size-8 shrink-0 overflow-hidden rounded-full ring-2 ring-tint/20 ring-inset focus-within:outline-2 focus-within:outline-ink"
                style={{ background }}
              >
                <span className="sr-only">Background colour</span>
                <input type="color" value={background} onChange={(event) => set({ background: event.target.value })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
              </label>
            )}
            <Segments
              label="Canvas background" value={custom ? "custom" : background} options={[["dark", "Dark"], ["light", "Light"], ["custom", "Custom"]]}
              onChange={(value) => {
                if (value !== "custom") set({ background: value });
                else if (!custom) set({ background: FIRST_COLOR });
              }}
            />
          </div>
        </Setting>
        <Setting name="Grid" about="Small dots behind everything">
          <Switch label="Grid" on={grid} onChange={(on) => set({ grid: on })} />
        </Setting>
      </Group>
    </>
  );
}
