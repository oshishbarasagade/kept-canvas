import { ChevronLeft, Minus, Plus } from "lucide-react";
import { describeTime, fromMinutes, toMinutes } from "@/lib/dates";

const DAY = 24 * 60;
const CELL =
  "h-9 rounded-[10px] tabular-nums transition-colors hover:bg-hover aria-pressed:bg-ink aria-pressed:font-semibold aria-pressed:text-on-ink";
const STEP = "grid size-9 place-items-center rounded-full ring-1 ring-tint/[0.1] ring-inset transition-colors hover:bg-hover";

/** Whether the user's country counts to 12 twice a day. */
const twelve = () => new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 === true;

type Props = { time: string; onChange: (time: string) => void; /** Leads back to the calendar, if there is one. */ onBack?: () => void };

/** A time that is put together with clicks alone. */
export function TimePicker({ time, onChange, onBack }: Props) {
  const minutes = toMinutes(time);
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const half = twelve();
  const pm = hour >= 12;
  const set = (h: number, m: number) => onChange(fromMinutes((h * 60 + m + DAY) % DAY));
  const hours = half
    ? Array.from({ length: 12 }, (_, i) => ({ value: ((i + 1) % 12) + (pm ? 12 : 0), name: String(i + 1) }))
    : Array.from({ length: 24 }, (_, i) => ({ value: i, name: String(i).padStart(2, "0") }));

  return (
    <div className={onBack ? "mt-4 animate-fade" : ""}>
      {onBack && <button
        type="button"
        onClick={onBack}
        className="-ml-2 flex h-8 items-center gap-1 rounded-[8px] pr-2.5 pl-1.5 text-muted transition-colors hover:bg-hover hover:text-ink"
      >
        <ChevronLeft size={16} strokeWidth={1.8} /> Calendar
      </button>}
      <div className="mt-2 flex items-center justify-between">
        <button type="button" aria-label="One minute earlier" onClick={() => set(hour, minute - 1)} className={STEP}>
          <Minus size={15} strokeWidth={2} />
        </button>
        <span aria-live="polite" className="text-[calc(27px*var(--text))] font-semibold tracking-[-0.02em] tabular-nums">
          {describeTime(time)}
        </span>
        <button type="button" aria-label="One minute later" onClick={() => set(hour, minute + 1)} className={STEP}>
          <Plus size={15} strokeWidth={2} />
        </button>
      </div>
      {half && (
        <div role="group" aria-label="Half of the day" className="mt-3 grid grid-cols-2 gap-1 rounded-[12px] bg-well p-1">
          {["AM", "PM"].map((name, i) => (
            <button
              key={name}
              type="button"
              aria-pressed={pm === !!i}
              onClick={() => set((hour % 12) + i * 12, minute)}
              className="h-8 rounded-[9px] text-muted transition-colors aria-pressed:bg-ink aria-pressed:font-medium aria-pressed:text-on-ink"
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <Grid label="Hour">
        {hours.map(({ value, name }) => (
          <button key={value} type="button" aria-pressed={value === hour} onClick={() => set(value, minute)} className={half ? CELL : `${CELL} !h-7`}>
            {name}
          </button>
        ))}
      </Grid>
      <Grid label="Minute">
        {Array.from({ length: 12 }, (_, i) => i * 5).map((value) => (
          <button key={value} type="button" aria-pressed={value === minute} onClick={() => set(hour, value)} className={CELL}>
            {String(value).padStart(2, "0")}
          </button>
        ))}
      </Grid>
    </div>
  );
}

const Grid = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div role="group" aria-label={label} className="mt-3">
    <p className="mb-1 text-[calc(11.5px*var(--text))] text-muted">{label}</p>
    <div className="grid grid-cols-6 gap-1">{children}</div>
  </div>
);
