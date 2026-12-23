import { useState } from "react";
import { addCountdown, changeCountdown } from "@/lib/cards";
import { getState, useStore } from "@/lib/store";
import { countdownWords } from "@/lib/paint";
import { Calendar } from "./DatesDialog";
import { Dialog } from "./Dialog";

const NOTHING = new Set<string>();

/** Adds a card that counts the days until a date, or changes one. */
export function CountdownDialog() {
  const { id, at } = useStore((s) => s.counting)!;
  const today = useStore((s) => s.today);
  const existing = id ? getState().elements[id] : undefined;
  const card = existing?.type === "countdown" ? existing : null;
  const [title, setTitle] = useState(card?.title ?? "");
  const [date, setDate] = useState(card?.date);
  const close = () => useStore.setState({ counting: null });
  const heading = card ? "Edit countdown" : "Add countdown";
  const words = date && countdownWords({ date }, today).join(" ").trim();

  function save() {
    if (!date) return;
    close();
    if (card) changeCountdown(card.id, title.trim(), date);
    else addCountdown(title.trim(), date, at);
  }

  return (
    <Dialog label={heading} onClose={close} className="m-auto w-[332px] p-5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <h2 className="text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em]">{heading}</h2>
        <input
          data-focus
          aria-label="What are you counting down to?"
          placeholder="Trip to Germany"
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
          className="mt-4 h-9 w-full rounded-[9px] bg-well px-3 ring-1 ring-tint/[0.09] transition-shadow outline-none ring-inset select-text placeholder:text-faint focus:ring-tint/30"
        />
        <Calendar chosen={date} today={today} marked={NOTHING} onChoose={setDate} />
        <div className="mt-4 flex items-center gap-2">
          <span aria-live="polite" className="flex-1 font-medium">
            {words || <span className="font-normal text-muted">Choose a day</span>}
          </span>
          <button
            type="button"
            onClick={close}
            className="h-9 rounded-[9px] px-3 font-medium text-muted transition-colors hover:bg-hover hover:text-ink"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!date}
            className="h-9 rounded-[10px] bg-ink px-4 font-medium text-on-ink transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {card ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
