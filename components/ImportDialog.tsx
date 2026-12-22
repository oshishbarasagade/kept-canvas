import { useEffect, useState } from "react";
import { type Backup, readBackup, type RestoreMode } from "@/lib/backup";
import { readFolder } from "@/lib/folder";
import { adoptFolder } from "@/lib/folder-sync";
import { type ImportSource, useStore } from "@/lib/store";
import { UNSORTED_ID } from "@/lib/types";
import { importBackup } from "@/lib/workspace";
import { Dialog } from "./Dialog";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function describe({ elements, canvases, createdAt }: Backup) {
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
  const places = canvases.filter((c) => c.id !== UNSORTED_ID).length;
  const where = places > 1 ? ` on ${places} canvases` : "";
  return `${contents || "No items"}${where}${when}.`;
}

/** Checks the chosen file or folder first. Nothing changes until the user picks how to import it. */
export function ImportDialog({ source, onClose }: { source: ImportSource; onClose: () => void }) {
  const isFolder = source.kind === "folder";
  const [backup, setBackup] = useState<Backup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const waiting = useStore((s) => Object.keys(s.unsorted).length > 0);
  const canvasCount = useStore((s) => s.canvases.length);
  const isEmpty = useStore((s) => s.canvases.length < 2 && !Object.keys(s.elements).length && !Object.keys(s.unsorted).length);

  useEffect(() => {
    let cancelled = false;
    (source.kind === "file" ? readBackup(source.file) : readFolder(source.handle)).then(
      (b) => !cancelled && setBackup(b),
      (e) => !cancelled && setError(e instanceof Error ? e.message : "This file can’t be read."),
    );
    return () => {
      cancelled = true;
    };
  }, [source]);

  async function run(mode: RestoreMode) {
    if (!backup) return;
    setImporting(true);
    try {
      await importBackup(backup, mode);
      if (source.kind === "folder") void adoptFolder(source.handle);
      onClose();
    } catch (e) {
      setImporting(false);
      setError(e instanceof Error ? e.message : "The import failed. Nothing was changed.");
    }
  }

  const busy = importing || (!backup && !error);

  return (
    <Dialog
      label="Import"
      onClose={() => !importing && onClose()}
      className="m-auto w-[380px] p-5"
    >
      <h2 className="text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em]">
        {error ? "Import didn’t work" : isFolder ? `“${source.handle.name}” already has a workspace` : "Import Backup"}
      </h2>
      <p aria-live="polite" className="mt-1.5 leading-5 text-muted">
        {error ?? (importing ? "Restoring…" : backup ? describe(backup) : "Checking…")}
      </p>

      {backup && !error && (
        <div className="mt-4 flex flex-col gap-2">
          {!isEmpty && (
            <Choice
              title="Add to workspace"
              text="Keeps your items and skips duplicates."
              disabled={importing}
              onClick={() => run("merge")}
            />
          )}
          <Choice
            title={isEmpty ? "Restore" : "Replace workspace"}
            text={
              isEmpty
                ? "Brings back all items, positions and names."
                : `Removes your ${canvasCount > 1 ? `${canvasCount} canvases` : "current canvas"}${waiting ? " and what is in Unsorted" : ""}. You can undo it right after.`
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
          className="h-8 rounded-[9px] bg-tint/[0.08] px-3.5 font-medium transition-colors hover:bg-tint/[0.14] disabled:opacity-40"
        >
          {error && !busy ? "Close" : "Cancel"}
        </button>
      </div>
    </Dialog>
  );
}

function Choice(p: { title: string; text: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={p.disabled}
      onClick={p.onClick}
      className="rounded-[12px] bg-tint/[0.04] px-3.5 py-3 text-left ring-1 ring-tint/[0.07] transition-colors ring-inset hover:bg-tint/[0.08] disabled:opacity-50"
    >
      <span className="block font-medium">{p.title}</span>
      <span className="mt-0.5 block text-[calc(12px*var(--text))] leading-[17px] text-muted">{p.text}</span>
    </button>
  );
}
