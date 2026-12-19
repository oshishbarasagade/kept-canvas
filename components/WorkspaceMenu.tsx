import { Check, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { updateSettings, useStore } from "@/lib/store";
import { type CanvasInfo, DEFAULT_CANVAS_NAME, DEFAULT_SETTINGS } from "@/lib/types";
import { createCanvas, deleteCanvas, renameCanvas, switchCanvas } from "@/lib/workspace";
import { NameField } from "./NameField";
import { Popover } from "./Popover";

/** Workspace and canvas name in the top bar. Opens the list of canvases. */
export function WorkspaceMenu() {
  const workspaceName = useStore((s) => s.settings.workspaceName);
  const canvasName = useStore((s) => s.canvases.find((c) => c.id === s.canvasId)?.name);
  return (
    <Popover
      label="Workspace and canvases"
      align="left"
      width={272}
      className="flex h-[var(--row)] max-w-full items-center rounded-[8px] px-2.5 text-[calc(13px*var(--text))] transition-colors hover:bg-hover aria-expanded:bg-hover"
      trigger={
        <>
          <span className="max-w-[30vw] truncate font-semibold max-[480px]:hidden">{workspaceName}</span>
          <ChevronDown size={13} strokeWidth={2} className="mt-px ml-1.5 shrink-0 text-faint max-[480px]:hidden" />
          <span className="mx-3.5 h-3.5 w-px shrink-0 bg-tint/10 max-[480px]:hidden" />
          <span data-testid="canvas-name" className="truncate font-medium text-ink/85">
            {canvasName}
          </span>
          <ChevronDown size={13} strokeWidth={2} className="mt-px ml-1.5 shrink-0 text-faint min-[481px]:hidden" />
        </>
      }
    >
      {(close) => <Panel close={close} />}
    </Popover>
  );
}

function Panel({ close }: { close: () => void }) {
  const canvases = useStore((s) => s.canvases);
  const workspaceName = useStore((s) => s.settings.workspaceName);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  return (
    <>
      <label className="block border-b border-line p-3">
        <span className="mb-1.5 block px-0.5 text-[calc(11.5px*var(--text))] font-medium text-muted">Workspace</span>
        <NameField
          value={workspaceName}
          fallback={DEFAULT_SETTINGS.workspaceName}
          onChange={(name) => updateSettings({ workspaceName: name })}
        />
      </label>
      <div className="p-1.5">
        <h2 className="px-2 pt-1.5 pb-1 text-[calc(11.5px*var(--text))] font-medium text-muted">Canvases</h2>
        <ul className="max-h-[min(320px,45vh)] overflow-y-auto">
          {canvases.map((canvas) => (
            <li key={canvas.id}>
              {renaming === canvas.id ? (
                <div className="p-0.5">
                  <NameField
                    value={canvas.name}
                    fallback={DEFAULT_CANVAS_NAME}
                    label="Canvas name"
                    focus
                    onChange={(name) => renameCanvas(canvas.id, name)}
                    onDone={() => setRenaming(null)}
                  />
                </div>
              ) : (
                <Row
                  canvas={canvas}
                  canDelete={canvases.length > 1}
                  confirming={deleting === canvas.id}
                  onOpen={() => {
                    close();
                    void switchCanvas(canvas.id);
                  }}
                  onRename={() => setRenaming(canvas.id)}
                  onDelete={() => {
                    if (deleting !== canvas.id) return setDeleting(canvas.id);
                    setDeleting(null);
                    void deleteCanvas(canvas.id);
                  }}
                  onLeave={() => setDeleting(null)}
                />
              )}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => {
            close();
            void createCanvas();
          }}
          className="mt-0.5 flex h-[var(--row)] w-full items-center gap-2 rounded-[8px] px-2 text-left text-muted transition-colors hover:bg-hover hover:text-ink focus-visible:-outline-offset-2"
        >
          <Plus size={14} strokeWidth={1.8} />
          New canvas
        </button>
      </div>
    </>
  );
}

function Row(p: {
  canvas: CanvasInfo;
  canDelete: boolean;
  confirming: boolean;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
  onLeave: () => void;
}) {
  const current = useStore((s) => s.canvasId === p.canvas.id);
  const { name } = p.canvas;
  const action =
    "grid h-6 min-w-6 shrink-0 place-items-center rounded-[6px] text-muted transition-opacity hover:bg-tint/10 hover:text-ink focus-visible:opacity-100 pointer-coarse:opacity-100";
  return (
    <div
      onMouseLeave={p.onLeave}
      className="group flex h-[var(--row)] items-center gap-0.5 rounded-[8px] pr-1 transition-colors hover:bg-hover"
    >
      <button
        type="button"
        aria-current={current || undefined}
        onClick={p.onOpen}
        className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-[8px] px-2 text-left focus-visible:-outline-offset-2"
      >
        <Check size={14} strokeWidth={2} className={`shrink-0 ${current ? "" : "opacity-0"}`} />
        <span className={`truncate ${current ? "font-medium" : ""}`}>{name}</span>
      </button>
      {!p.confirming && (
        <button
          type="button"
          aria-label={`Rename ${name}`}
          onClick={p.onRename}
          className={`${action} opacity-0 group-hover:opacity-100`}
        >
          <Pencil size={12.5} strokeWidth={1.8} />
        </button>
      )}
      {p.canDelete && (
        <button
          type="button"
          aria-label={p.confirming ? `Confirm deleting ${name}` : `Delete ${name}`}
          onClick={p.onDelete}
          className={
            p.confirming
              ? "h-6 shrink-0 rounded-[6px] bg-bad/15 px-2 text-[calc(11.5px*var(--text))] font-medium text-bad hover:bg-bad/25"
              : `${action} opacity-0 group-hover:opacity-100`
          }
        >
          {p.confirming ? "Delete?" : <Trash2 size={12.5} strokeWidth={1.8} />}
        </button>
      )}
    </div>
  );
}
