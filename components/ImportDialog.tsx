import { useEffect, useRef, useState } from "react";
import { type Backup, readBackup, type RestoreMode } from "@/lib/backup";
import { useStore } from "@/lib/store";
import { importBackup } from "@/lib/workspace";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function describe({ elements, createdAt }: Backup) {
  const count = (...types: string[]) => elements.filter((el) => types.includes(el.type)).length;
  const parts = [
    [count("note", "text"), "note"],
    [count("image"), "image"],
    [count("video"), "video"],
  ] as const;
  const contents = parts.filter(([n]) => n).map(([n, word]) => plural(n, word)).join(", ");
  const date = new Date(createdAt);
  const when = Number.isNaN(date.getTime())
    ? ""
    : ` from ${date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`;
  return `${contents || "An empty canvas"}${when}.`;
}

/** Checks the chosen file first. Nothing changes until the user picks how to import it. */
export function ImportDialog({ file, onClose }: { file: File; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const existing = useStore((s) => Object.keys(s.elements).length);

  useEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
    let cancelled = false;
    readBackup(file).then(
      (b) => !cancelled && setBackup(b),
      (e) => !cancelled && setError(e instanceof Error ? e.message : "This file can’t be read."),
    );
    return () => {
      cancelled = true;
    };
  }, [file]);

  async function run(mode: RestoreMode) {
    if (!backup) return;
    setImporting(true);
    try {
      await importBackup(backup, mode);
      onClose();
    } catch (e) {
      setImporting(false);
      setError(e instanceof Error ? e.message : "The import failed. Nothing was changed.");
    }
  }

  const busy = importing || (!backup && !error);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="import-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!importing) onClose();
      }}
      className="m-auto w-[380px] max-w-[calc(100vw-32px)] animate-enter rounded-[18px] bg-raised p-5 text-ink shadow-panel backdrop:animate-fade backdrop:bg-black/50"
    >
      <h2 id="import-title" className="text-[15px] font-semibold tracking-[-0.01em]">
        {error ? "Import didn’t work" : "Import Backup"}
      </h2>
      <p aria-live="polite" className="mt-1.5 leading-5 text-muted">
        {error ?? (importing ? "Restoring…" : backup ? describe(backup) : "Checking the file…")}
      </p>

      {backup && !error && (
        <div className="mt-4 flex flex-col gap-2">
          {existing > 0 && (
            <Choice
              title="Add to canvas"
              text="Keeps your items and skips duplicates."
              disabled={importing}
              onClick={() => run("merge")}
            />
          )}
          <Choice
            title={existing > 0 ? "Replace canvas" : "Restore"}
            text={
              existing > 0
                ? `Removes ${plural(existing, "current item")}. You can undo this.`
                : "Brings back all items, positions and names."
            }
            disabled={importing}
            onClick={() => run("replace")}
          />
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          disabled={importing}
          onClick={onClose}
          className="h-8 rounded-[9px] bg-white/[0.08] px-3.5 font-medium transition-colors hover:bg-white/[0.14] disabled:opacity-40"
        >
          {error && !busy ? "Close" : "Cancel"}
        </button>
      </div>
    </dialog>
  );
}

function Choice(p: { title: string; text: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={p.disabled}
      onClick={p.onClick}
      className="rounded-[12px] bg-white/[0.04] px-3.5 py-3 text-left ring-1 ring-white/[0.07] transition-colors ring-inset hover:bg-white/[0.08] disabled:opacity-50"
    >
      <span className="block font-medium">{p.title}</span>
      <span className="mt-0.5 block text-[12px] leading-[17px] text-muted">{p.text}</span>
    </button>
  );
}
