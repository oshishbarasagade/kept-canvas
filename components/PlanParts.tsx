import {
  BookOpen, Brain, Briefcase, Camera, Clapperboard, CodeXml, Dumbbell, Footprints, GraduationCap, Heart, Languages, type LucideIcon, Moon, Music, Palette, PenLine, Star, Utensils,
} from "lucide-react";
import type { ReactNode } from "react";
import { hueOf } from "@/lib/plan";
import type { PlanHabit } from "@/lib/types";

export const ICONS: Record<string, LucideIcon> = {
  star: Star, video: Clapperboard, code: CodeXml, language: Languages, gym: Dumbbell, photo: Camera, book: BookOpen, study: GraduationCap, write: PenLine,
  work: Briefcase, music: Music, art: Palette, mind: Brain, walk: Footprints, food: Utensils, sleep: Moon, heart: Heart,
};

export const SMALL = "text-[calc(11.5px*var(--text))]";
export const FIELD =
  "h-9 rounded-[9px] bg-well px-3 ring-1 ring-tint/[0.09] transition-shadow outline-none ring-inset select-text placeholder:text-faint focus:ring-tint/30";
export const CHIP =
  "h-8 rounded-full px-3 whitespace-nowrap ring-1 ring-tint/[0.1] ring-inset transition-colors hover:bg-hover aria-pressed:bg-ink aria-pressed:font-medium aria-pressed:text-on-ink aria-pressed:ring-0";
export const SOLID = "flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-ink px-4 font-medium whitespace-nowrap text-on-ink transition-opacity hover:opacity-90 disabled:opacity-35";
export const QUIET = "h-9 rounded-[10px] px-3 whitespace-nowrap text-muted transition-colors hover:bg-hover hover:text-ink";

export const tint = (color: string, percent: number) => `color-mix(in srgb, ${color} ${percent}%, transparent)`;

/** For forms that open far down in the window. */
export const intoView = (node: HTMLElement | null) => node?.scrollIntoView({ block: "nearest" });

export function HabitIcon({ habit, size = 36 }: { habit: Pick<PlanHabit, "icon" | "hue">; size?: number }) {
  const Icon = ICONS[habit.icon] ?? Star;
  const color = hueOf(habit);
  return (
    <span className="grid shrink-0 place-items-center" style={{ width: size, height: size, borderRadius: size * 0.3, color, background: tint(color, 16) }}>
      <Icon size={size * 0.5} strokeWidth={1.8} />
    </span>
  );
}

type SegmentsProps<T extends string> = { label: string; value: T; options: readonly (readonly [value: T, name: ReactNode])[]; onChange: (value: T) => void; className?: string };

/** A few choices next to each other, of which one is always on. */
export function Segments<T extends string>({ label, value, options, onChange, className = "" }: SegmentsProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex rounded-[10px] bg-well p-[3px] ${className}`}>
      {options.map(([option, name]) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          onClick={() => onChange(option)}
          className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[7px] px-3 whitespace-nowrap text-muted transition-colors hover:text-ink aria-checked:bg-chosen aria-checked:font-medium aria-checked:text-ink aria-checked:shadow-chosen"
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** The most important panel of a view, with some light of its colour in the corner. */
export const HERO = "rounded-[18px] bg-well p-5 ring-1 ring-tint/[0.07] ring-inset max-[560px]:p-4";
export const glow = (color: string) => ({ backgroundImage: `radial-gradient(420px 180px at 0 0, ${tint(color, 13)}, transparent)` });

/** A part of a form: a small name with its value below. */
export const TILE = "flex min-w-0 flex-col rounded-[14px] bg-tint/[0.045] p-3.5 ring-1 ring-tint/[0.06] ring-inset";
/** The name of what is being made, as large as it will be read. */
export const TITLE = "w-full min-w-0 bg-transparent text-[calc(20px*var(--text))] font-semibold tracking-[-0.02em] outline-none select-text placeholder:text-faint";

export const TileName = ({ icon: Icon, color, children }: { icon: LucideIcon; color?: string; children: ReactNode }) => (
  <span className={`flex items-center gap-1.5 text-muted ${SMALL}`}>
    <Icon size={13} strokeWidth={2} style={{ color }} /> {children}
  </span>
);

export const Labelled = ({ name, children, className = "" }: { name: string; children: ReactNode; className?: string }) => (
  <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
    <span className={`text-muted ${SMALL}`} aria-hidden>{name}</span>
    {children}
  </div>
);
