import { ArrowLeft, CalendarCheck2, Download, Image, Redo2, Search, Settings, Share, Undo2, Upload } from "lucide-react";
import { useState } from "react";
import { isApple } from "@/lib/platform";
import { redo, setDialog, toast, undo, useStore } from "@/lib/store";
import { cameFrom, exportBackup, exportImage, goBack, retrySave } from "@/lib/workspace";
import { FocusTimer } from "./FocusTimer";
import { useRun } from "@/lib/plan-run";
import { WorkClock } from "./WorkClock";
import { pickBackup } from "./pickMedia";
import { Popover, TipBelow } from "./Popover";
import { WorkspaceMenu } from "./WorkspaceMenu";

export function TopBar() {
  const working = useRun((s) => s.run !== null);
  const needsHelp = useStore((s) => !!s.folder && !["synced", "syncing"].includes(s.folder.status));
  return (
    <header className="fixed inset-x-0 top-0 z-30 flex h-[calc(var(--bar)+env(safe-area-inset-top))] items-center gap-2 border-b max-[480px]:gap-0 border-line bg-bar pt-[env(safe-area-inset-top)] pr-2 pl-2">
      <div className="flex min-w-0 flex-1 items-center">
        <BackButton />
        <WorkspaceMenu />
      </div>
      <SaveIndicator />
      <div className="flex shrink-0 items-center gap-0.5">
        <HistoryButtons />
        <button
          type="button"
          aria-label="Search notes"
          className="icon-button has-tip relative"
          onClick={() => setDialog("search")}
        >
          <Search size={16.5} strokeWidth={1.6} />
          <TipBelow>
            Search <kbd>{isApple ? "⌘F" : "Ctrl F"}</kbd>
          </TipBelow>
        </button>
        <button
          type="button"
          aria-label="Upcoming tasks"
          className="icon-button has-tip relative"
          onClick={() => setDialog("upcoming")}
        >
          <CalendarCheck2 size={16.5} strokeWidth={1.6} />
          <TipBelow>Upcoming tasks</TipBelow>
        </button>
        <WorkClock />
        <div className={working ? "max-[480px]:hidden" : ""}>
          <FocusTimer />
        </div>
        <BackupMenu />
        <button
          type="button"
          aria-label="Settings"
          className="icon-button has-tip relative"
          onClick={() => setDialog("settings")}
        >
          <Settings size={17} strokeWidth={1.6} />
          {needsHelp && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-wait" />}
          <TipBelow align="right">Settings</TipBelow>
        </button>
      </div>
    </header>
  );
}

/** Leads out of a canvas that was opened from another one. */
function BackButton() {
  const target = useStore(cameFrom);
  if (!target) return null;
  return (
    <button
      type="button"
      aria-label={`Back to ${target.name}`}
      onClick={() => void goBack()}
      className="mr-1 flex h-[var(--row)] max-w-[30vw] shrink-0 items-center gap-1.5 rounded-[8px] px-2 text-muted transition-colors hover:bg-hover hover:text-ink"
    >
      <ArrowLeft size={15} strokeWidth={1.8} className="shrink-0" />
      <span className="truncate max-[480px]:hidden">{target.name}</span>
    </button>
  );
}

const STATUS = {
  saving: { text: "Saving…", dot: "bg-wait" },
  saved: { text: "Saved", dot: "bg-good" },
  error: { text: "Save failed", dot: "bg-bad" },
};

function SaveIndicator() {
  const status = useStore((s) => s.saveStatus);
  const { text, dot } = STATUS[status];
  const content = (
    <>
      <span className={`size-1.5 rounded-full ${dot}`} />
      <span className={status === "error" ? "" : "max-[480px]:sr-only"}>{text}</span>
    </>
  );
  const className = "flex h-8 shrink-0 items-center gap-[7px] px-2 text-[calc(11.5px*var(--text))] font-medium";
  if (status === "error") {
    return (
      <button
        type="button"
        onClick={() => void retrySave()}
        className={`has-tip relative rounded-[8px] text-bad hover:bg-hover ${className}`}
      >
        {content}
        <TipBelow>Try again</TipBelow>
      </button>
    );
  }
  return (
    <div data-testid="save-status" className={`text-muted ${className}`}>
      {content}
    </div>
  );
}

function HistoryButtons() {
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();
  return (
    <>
      <button
        type="button"
        aria-label="Undo"
        className="icon-button has-tip relative"
        disabled={!canUndo}
        onMouseDown={keepFocus}
        onClick={undo}
      >
        <Undo2 size={17} strokeWidth={1.6} />
        <TipBelow>
          Undo <kbd>{isApple ? "⌘Z" : "Ctrl Z"}</kbd>
        </TipBelow>
      </button>
      <button
        type="button"
        aria-label="Redo"
        className="icon-button has-tip relative"
        disabled={!canRedo}
        onMouseDown={keepFocus}
        onClick={redo}
      >
        <Redo2 size={17} strokeWidth={1.6} />
        <TipBelow>
          Redo <kbd>{isApple ? "⇧⌘Z" : "Ctrl Shift Z"}</kbd>
        </TipBelow>
      </button>
    </>
  );
}

function BackupMenu() {
  const [busy, setBusy] = useState(false);

  const selected = useStore((s) => s.selection.length);
  const isEmpty = useStore((s) => Object.keys(s.elements).length === 0);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast(error instanceof Error ? `Export failed. ${error.message}` : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Popover
        label="Backup and export"
        tip={busy ? "Exporting…" : "Backup and export"}
        align="right"
        width={248}
        className={`icon-button ${busy ? "animate-pulse" : ""}`}
        trigger={<Share size={16.5} strokeWidth={1.6} />}
      >
        {(close) => (
          <div className="flex flex-col p-1.5">
            <MenuItem
              icon={<Download size={16} strokeWidth={1.6} />}
              title="Export Backup"
              text="Save everything as a ZIP file"
              disabled={busy}
              onClick={() => {
                close();
                void run(exportBackup);
              }}
            />
            <MenuItem
              icon={<Upload size={16} strokeWidth={1.6} />}
              title="Import Backup"
              text="Restore from a ZIP file"
              onClick={() => {
                close();
                void pickBackup();
              }}
            />
            <div className="mx-2.5 my-1 h-px bg-line" />
            <MenuItem
              icon={<Image size={16} strokeWidth={1.6} />}
              title="Export as Image"
              text={
                selected
                  ? `PNG of ${selected} selected ${selected === 1 ? "item" : "items"}`
                  : "PNG of the whole canvas"
              }
              disabled={busy || isEmpty}
              onClick={() => {
                close();
                void run(exportImage);
              }}
            />
          </div>
        )}
      </Popover>
    </>
  );
}

function MenuItem(p: {
  icon: React.ReactNode;
  title: string;
  text: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={p.disabled}
      onClick={p.onClick}
      className="flex items-center gap-3 rounded-[9px] px-2.5 py-2 text-left transition-colors hover:bg-hover focus-visible:-outline-offset-2 disabled:opacity-40"
    >
      <span className="text-muted">{p.icon}</span>
      <span>
        <span className="block font-medium">{p.title}</span>
        <span className="block text-[calc(11.5px*var(--text))] text-muted">{p.text}</span>
      </span>
    </button>
  );
}
