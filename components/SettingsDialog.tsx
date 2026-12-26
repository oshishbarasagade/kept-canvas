import { CircleCheck, DatabaseBackup, Download, FolderOpen, Keyboard, type LucideIcon, Move, Palette, SlidersHorizontal, Upload, X, ZoomIn } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import {
  connectFolder,
  disconnectFolder,
  folderSupported,
  resumeFolder,
  reviewFolder,
  syncNow,
} from "@/lib/folder-sync";
import { HUES } from "@/lib/plan";
import { type FolderState, setDialog, toast, updateSettings, useStore } from "@/lib/store";
import { DEFAULT_SETTINGS, type WheelMode } from "@/lib/types";
import { exportBackup, requestPersistence, storageInfo } from "@/lib/workspace";
import { AppearancePanel } from "./AppearancePanel";
import { Dialog } from "./Dialog";
import { Switch } from "./Fields";
import { NameField } from "./NameField";
import { pickBackup } from "./pickMedia";
import { tint } from "./PlanParts";
import { Group, OPTION, Setting } from "./SettingParts";

type Section = "canvas" | "appearance" | "folder" | "backups";

const SECTIONS: { id: Section; label: string; about: string; icon: LucideIcon; hue: number; panel: () => ReactNode }[] = [
  { id: "canvas", label: "Canvas", about: "How you move around and add things", icon: SlidersHorizontal, hue: 1, panel: () => <CanvasPanel /> },
  { id: "appearance", label: "Font & Appearance", about: "Make Kept look the way you like", icon: Palette, hue: 5, panel: () => <AppearancePanel /> },
  { id: "folder", label: "Folder & Workspace", about: "A copy of everything as real files", icon: FolderOpen, hue: 2, panel: () => <FolderPanel /> },
  { id: "backups", label: "Backups", about: "Keep your work safe", icon: DatabaseBackup, hue: 3, panel: () => <BackupPanel /> },
];

const BUTTON =
  "flex h-9 items-center justify-center gap-2 rounded-[10px] bg-tint/[0.06] px-3.5 font-medium whitespace-nowrap transition-colors hover:bg-tint/[0.12] disabled:opacity-40 disabled:hover:bg-tint/[0.06]";

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  // A folder that needs attention is the likely reason for opening the settings.
  const needsHelp = useStore((s) => !!s.folder && !["synced", "syncing"].includes(s.folder.status));
  const [section, setSection] = useState<Section>(needsHelp ? "folder" : "canvas");
  const shown = SECTIONS.find((s) => s.id === section)!;
  return (
    <Dialog label="Settings" onClose={onClose} className="m-auto w-[820px] overflow-hidden">
      <div className="flex h-[620px] max-h-[calc(100dvh-32px)] max-sm:flex-col">
        <div className="shrink-0 bg-well p-3 sm:w-[226px]">
          <h2 className="px-2.5 pt-2 pb-4 text-[calc(17px*var(--text))] font-semibold tracking-[-0.015em] max-sm:pb-2.5">Settings</h2>
          <nav aria-label="Settings" className="flex gap-1 max-sm:overflow-x-auto sm:flex-col [&::-webkit-scrollbar]:hidden">
            {SECTIONS.map(({ id, label, icon: Icon, hue }) => (
              <button
                key={id}
                type="button"
                aria-current={section === id || undefined}
                onClick={() => setSection(id)}
                className="flex h-11 shrink-0 items-center gap-3 rounded-[12px] px-2 pr-3 text-left font-medium whitespace-nowrap text-muted transition-colors hover:text-ink focus-visible:-outline-offset-2 aria-[current]:bg-tint/[0.08] aria-[current]:text-ink"
              >
                <span className="grid size-7 place-items-center rounded-[9px]" style={{ color: HUES[hue], background: tint(HUES[hue]!, 17) }}><Icon size={15} strokeWidth={1.9} /></span>
                {label}
              </button>
            ))}
          </nav>
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex items-start gap-3 border-b border-line py-4 pr-4 pl-6 max-sm:pl-5">
            <div className="min-w-0 flex-1">
              <h3 className="text-[calc(16px*var(--text))] font-semibold tracking-[-0.015em]">{shown.label}</h3>
              <p className="text-muted">{shown.about}</p>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="icon-button max-sm:!absolute max-sm:top-3 max-sm:right-3"><X size={16} strokeWidth={1.8} /></button>
          </header>
          <div key={section} className="min-h-0 flex-1 animate-fade overflow-y-auto px-6 py-5 max-sm:px-5">{shown.panel()}</div>
        </div>
      </div>
    </Dialog>
  );
}

const MODES: { mode: WheelMode; label: string; about: string; icon: LucideIcon }[] = [
  { mode: "pan", label: "Pan", about: "Moves the canvas", icon: Move },
  { mode: "zoom", label: "Zoom", about: "Gets closer or further away", icon: ZoomIn },
];

function CanvasPanel() {
  const wheelMode = useStore((s) => s.settings.wheelMode);
  const linkPreviews = useStore((s) => s.settings.linkPreviews);
  return (
    <>
      <Group title="Scroll wheel" about="What scrolling does on the canvas. Ctrl or ⌘ always zooms.">
        <div role="radiogroup" aria-label="Scroll wheel" className="grid grid-cols-2 gap-2.5">
          {MODES.map(({ mode, label, about, icon: Icon }) => (
            <button key={mode} type="button" role="radio" aria-checked={wheelMode === mode} aria-label={label} onClick={() => updateSettings({ wheelMode: mode })} className={`${OPTION} p-4`}>
              <Icon size={20} strokeWidth={1.8} className={wheelMode === mode ? "" : "text-muted"} />
              <span className="mt-3 block font-semibold">{label}</span>
              <span className="block text-[calc(12px*var(--text))] text-muted">{about}</span>
            </button>
          ))}
        </div>
      </Group>
      <Group title="More" card>
        <Setting
          name="Link previews"
          about="Shows title, text and picture of a website. For that, the address of a new link goes through the server this app comes from, which doesn’t keep it."
        >
          <Switch label="Load previews for new links" on={linkPreviews} onChange={(on) => updateSettings({ linkPreviews: on })} />
        </Setting>
        <Setting name="Keyboard shortcuts" about="Everything on the canvas has a key.">
          <button type="button" className={BUTTON} onClick={() => setDialog("shortcuts")}><Keyboard size={15} strokeWidth={1.8} /> Show shortcuts</button>
        </Setting>
      </Group>
    </>
  );
}

function FolderPanel() {
  const folder = useStore((s) => s.folder);
  const workspaceName = useStore((s) => s.settings.workspaceName);
  return (
    <>
      <Group
        title="Connected folder"
        about="Keeps an up-to-date copy of your workspace as real files on this computer. Claude can read it and add to it if you set that up."
      >
        {folder ? (
          <Connected folder={folder} />
        ) : folderSupported() ? (
          <button type="button" className={BUTTON} onClick={() => void connectFolder()}>
            <FolderOpen size={15} strokeWidth={1.7} />
            Connect a folder
          </button>
        ) : (
          <p className="rounded-[10px] bg-well px-3 py-2.5 leading-[19px] text-muted">
            This browser doesn’t give websites access to folders. It works in Chrome and Edge on a
            computer. Here, you can export backups instead.
          </p>
        )}
      </Group>
      <Group title="Workspace name">
        <NameField
          label="Workspace name"
          value={workspaceName}
          fallback={DEFAULT_SETTINGS.workspaceName}
          onChange={(name) => updateSettings({ workspaceName: name })}
        />
      </Group>
    </>
  );
}

const DOTS: Record<FolderState["status"], string> = {
  synced: "bg-good",
  syncing: "bg-wait",
  paused: "bg-wait",
  conflict: "bg-bad",
  error: "bg-bad",
};

function describe({ status, syncedAt, message }: FolderState) {
  if (status === "syncing") return "Updating…";
  if (status === "paused") return "Paused. The browser needs your permission again.";
  if (status === "conflict") {
    return "Something else changed this folder, so it is no longer updated. Review it to continue.";
  }
  if (status === "error") return message;
  if (!syncedAt) return "Connected";
  const time = new Date(syncedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return `Up to date, ${time}`;
}

function Connected({ folder }: { folder: FolderState }) {
  const { status, name } = folder;
  const [label, run] =
    status === "paused"
      ? (["Allow access", resumeFolder] as const)
      : status === "conflict"
        ? (["Review", reviewFolder] as const)
        : (["Sync now", syncNow] as const);
  return (
    <>
      <div className="flex gap-2 max-[440px]:flex-wrap">
        <div
          data-testid="folder-name"
          className="flex h-9 min-w-0 flex-1 items-center truncate rounded-[10px] bg-well px-3 ring-1 ring-tint/[0.07] ring-inset max-[440px]:basis-full"
        >
          <span className="truncate">{name}</span>
        </div>
        <button type="button" className={BUTTON} disabled={status === "syncing"} onClick={() => void run()}>
          {label}
        </button>
        <button type="button" className={`${BUTTON} text-bad`} onClick={() => void disconnectFolder()}>
          Disconnect
        </button>
      </div>
      <p role="status" className="mt-2.5 flex items-baseline gap-2 text-[calc(12px*var(--text))] leading-[17px] text-muted">
        <span className={`size-1.5 shrink-0 -translate-y-px rounded-full ${DOTS[status]}`} />
        {describe(folder)}
      </p>
    </>
  );
}

function formatBytes(bytes: number) {
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

function BackupPanel() {
  const folder = useStore((s) => s.folder);
  const status = useStore((s) => s.saveStatus);
  const [busy, setBusy] = useState(false);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof storageInfo>> | null>(null);
  const offline = !!navigator.serviceWorker?.controller;
  const used = storage?.quota ? Math.min(1, storage.usage / storage.quota) : 0;

  useEffect(() => {
    // Again after each save, because that is what changes it.
    if (status !== "saving") storageInfo().then(setStorage, () => {});
  }, [status]);

  async function protect() {
    const persisted = await requestPersistence(true);
    setStorage((s) => s && { ...s, persisted });
    if (!persisted) {
      toast("Your browser declined for now. Installing or bookmarking Kept usually helps.");
    }
  }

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
      <Group title="Backup" about="One ZIP file with every canvas, image and video.">
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" aria-label="Export Backup" className={`${OPTION} p-4 disabled:opacity-50`} disabled={busy} onClick={() => void runExport()}>
            <Download size={20} strokeWidth={1.8} style={{ color: HUES[3] }} />
            <span className="mt-3 block font-semibold">{busy ? "Exporting…" : "Export Backup"}</span>
            <span className="block text-[calc(12px*var(--text))] text-muted">Save a file to keep</span>
          </button>
          <button type="button" aria-label="Import Backup" className={`${OPTION} p-4`} onClick={pickBackup}>
            <Upload size={20} strokeWidth={1.8} style={{ color: HUES[1] }} />
            <span className="mt-3 block font-semibold">Import Backup</span>
            <span className="block text-[calc(12px*var(--text))] text-muted">Bring one back</span>
          </button>
        </div>
      </Group>
      <Group
        title="Storage" card
        about={
          folder
            ? `Your workspace is stored in this browser, with a copy in “${folder.name}”.`
            : "Your workspace is stored only in this browser. Clearing its site data deletes it."
        }
      >
        <div className="py-3.5">
          <div className="flex justify-between gap-4">
            <span className="font-medium">Used</span>
            <span className="text-muted tabular-nums">{storage?.quota ? `${formatBytes(storage.usage)} of ${formatBytes(storage.quota)}` : "Not reported"}</span>
          </div>
          <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-tint/[0.08]">
            <div className={`h-full rounded-full ${used > 0.9 ? "bg-bad" : "bg-good"}`} style={{ width: `${Math.max(used * 100, 1.5)}%` }} />
          </div>
        </div>
        <Setting name="Safe from browser cleanup">
          {storage?.persisted ? <Fine>Yes</Fine> : <button type="button" onClick={protect} className={BUTTON}>Turn on</button>}
        </Setting>
        <Setting name="Works offline">{offline ? <Fine>Ready</Fine> : <span className="text-muted">After the next visit</span>}</Setting>
      </Group>
    </>
  );
}

const Fine = ({ children }: { children: ReactNode }) => (
  <span className="flex items-center gap-1.5 text-good"><CircleCheck size={15} strokeWidth={2} /> {children}</span>
);
