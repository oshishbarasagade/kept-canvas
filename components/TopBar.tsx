import { ChevronDown, Download, Redo2, Settings, Share, Undo2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { redo, toast, undo, updateSettings, useStore } from "@/lib/store";
import { DEFAULT_SETTINGS } from "@/lib/types";
import { exportBackup, retrySave } from "@/lib/workspace";
import { ImportDialog } from "./ImportDialog";
import { Popover, TipBelow } from "./Popover";
import { SettingsPanel } from "./SettingsPanel";

const isApple = /Mac|iP(hone|ad|od)/.test(navigator.platform);

export function TopBar() {
  const { workspaceName, canvasName } = useStore((s) => s.settings);
  return (
    <header className="fixed inset-x-0 top-0 z-30 flex h-[calc(44px+env(safe-area-inset-top))] items-center gap-2 border-b max-[480px]:gap-0 border-line bg-[#232429] pt-[env(safe-area-inset-top)] pr-2 pl-2">
      <div className="flex min-w-0 flex-1 items-center">
        <Popover
          label="Rename workspace and canvas"
          align="left"
          width={264}
          className="flex h-8 max-w-[38vw] items-center gap-1.5 rounded-[8px] px-2.5 text-[13px] font-semibold transition-colors hover:bg-hover aria-expanded:bg-hover"
          trigger={
            <>
              <span className="truncate">{workspaceName}</span>
              <ChevronDown size={13} strokeWidth={2} className="mt-px shrink-0 text-faint" />
            </>
          }
        >
          {() => <NamesPanel />}
        </Popover>
        <div className="mx-2 h-3.5 w-px max-[480px]:mx-1 shrink-0 bg-white/10" />
        <h1 className="truncate px-1 text-[13px] font-medium text-ink/85">{canvasName}</h1>
      </div>
      <SaveIndicator />
      <div className="flex shrink-0 items-center gap-0.5">
        <HistoryButtons />
        <BackupMenu />
        <Popover
          label="Settings"
          tip="Settings"
          align="right"
          width={296}
          className="icon-button"
          trigger={<Settings size={17} strokeWidth={1.6} />}
        >
          {() => <SettingsPanel />}
        </Popover>
      </div>
    </header>
  );
}

function NamesPanel() {
  return (
    <div className="flex flex-col gap-3 p-3.5">
      <NameField label="Workspace" name="workspaceName" autoFocus />
      <NameField label="Canvas" name="canvasName" />
    </div>
  );
}

function NameField(p: { label: string; name: "workspaceName" | "canvasName"; autoFocus?: boolean }) {
  const value = useStore((s) => s.settings[p.name]);
  const [draft, setDraft] = useState(value);
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11.5px] font-medium text-muted">{p.label}</span>
      <input
        value={draft}
        maxLength={60}
        spellCheck={false}
        autoFocus={p.autoFocus}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setDraft(event.target.value);
          updateSettings({ [p.name]: event.target.value.trim() || DEFAULT_SETTINGS[p.name] });
        }}
        onBlur={() => setDraft(value)}
        className="h-8 w-full rounded-[8px] bg-black/20 px-2.5 text-[13px] ring-1 ring-white/[0.07] transition-shadow outline-none ring-inset select-text focus:ring-white/30"
      />
    </label>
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
  const className = "flex h-8 shrink-0 items-center gap-[7px] px-2 text-[11.5px] font-medium";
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
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function runExport() {
    setBusy(true);
    try {
      await exportBackup();
    } catch (error) {
      toast(error instanceof Error ? `Export failed. ${error.message}` : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Popover
        label="Backup"
        tip={busy ? "Exporting…" : "Backup"}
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
                void runExport();
              }}
            />
            <MenuItem
              icon={<Upload size={16} strokeWidth={1.6} />}
              title="Import Backup"
              text="Restore from a ZIP file"
              onClick={() => {
                close();
                input.current?.click();
              }}
            />
          </div>
        )}
      </Popover>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        hidden
        data-testid="import-input"
        onChange={(event) => {
          setFile(event.target.files?.[0] ?? null);
          // Allows choosing the same file again.
          event.target.value = "";
        }}
      />
      {file && <ImportDialog file={file} onClose={() => setFile(null)} />}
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
        <span className="block text-[11.5px] text-muted">{p.text}</span>
      </span>
    </button>
  );
}
