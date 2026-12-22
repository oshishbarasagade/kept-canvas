import {
  ALargeSmall,
  DatabaseBackup,
  Download,
  FolderOpen,
  type LucideIcon,
  SlidersHorizontal,
  Upload,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import {
  connectFolder,
  disconnectFolder,
  folderSupported,
  resumeFolder,
  reviewFolder,
  syncNow,
} from "@/lib/folder-sync";
import { type FolderState, setDialog, toast, updateSettings, useStore } from "@/lib/store";
import { DEFAULT_SETTINGS, type WheelMode } from "@/lib/types";
import { exportBackup, requestPersistence, storageInfo } from "@/lib/workspace";
import { AppearancePanel } from "./AppearancePanel";
import { Dialog } from "./Dialog";
import { NameField } from "./NameField";
import { pickBackup } from "./pickMedia";

type Section = "canvas" | "appearance" | "folder" | "backups";

const SECTIONS: { id: Section; label: string; icon: LucideIcon; panel: () => ReactNode }[] = [
  { id: "canvas", label: "Canvas", icon: SlidersHorizontal, panel: () => <CanvasPanel /> },
  {
    id: "appearance",
    label: "Font & Appearance",
    icon: ALargeSmall,
    panel: () => <AppearancePanel />,
  },
  { id: "folder", label: "Folder & Workspace", icon: FolderOpen, panel: () => <FolderPanel /> },
  { id: "backups", label: "Backups", icon: DatabaseBackup, panel: () => <BackupPanel /> },
];

const BUTTON =
  "flex h-8 items-center justify-center gap-2 rounded-[9px] px-3.5 font-medium whitespace-nowrap ring-1 ring-tint/10 ring-inset transition-colors hover:bg-hover disabled:opacity-40 disabled:hover:bg-transparent";

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  // A folder that needs attention is the likely reason for opening the settings.
  const needsHelp = useStore((s) => !!s.folder && !["synced", "syncing"].includes(s.folder.status));
  const [section, setSection] = useState<Section>(needsHelp ? "folder" : "canvas");
  return (
    <Dialog label="Settings" onClose={onClose} className="m-auto w-[690px] overflow-hidden">
      <div className="flex h-[500px] max-h-[calc(100dvh-48px)] max-sm:flex-col">
        <div className="shrink-0 border-line p-3 max-sm:border-b sm:w-[196px] sm:border-r">
          <h2 className="px-2.5 pt-2 pb-4 text-[calc(15px*var(--text))] font-semibold tracking-[-0.01em] max-sm:pb-2.5">
            Settings
          </h2>
          <nav aria-label="Settings" className="flex gap-1 max-sm:overflow-x-auto sm:flex-col">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={section === id || undefined}
                onClick={() => setSection(id)}
                className={`flex h-9 shrink-0 items-center gap-2.5 rounded-[10px] px-2.5 text-left font-medium whitespace-nowrap transition-colors focus-visible:-outline-offset-2 ${
                  section === id ? "bg-tint/[0.08] text-ink" : "text-muted hover:text-ink"
                }`}
              >
                <Icon size={15} strokeWidth={1.7} className="max-sm:hidden" />
                {label}
              </button>
            ))}
          </nav>
        </div>
        <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto px-6 pt-6 pb-5">
          {SECTIONS.find((s) => s.id === section)!.panel()}
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="icon-button !absolute top-3 right-3"
        >
          <X size={16} strokeWidth={1.7} />
        </button>
      </div>
    </Dialog>
  );
}

const Block = (p: { title: string; text?: ReactNode; children?: ReactNode }) => (
  <section className="not-first:mt-5 not-first:border-t not-first:border-line not-first:pt-5">
    <h3 className="pr-8 font-semibold">{p.title}</h3>
    {p.text && <p className="mt-0.5 pr-8 leading-[19px] text-muted">{p.text}</p>}
    {p.children && <div className="mt-3">{p.children}</div>}
  </section>
);

const MODES: { mode: WheelMode; label: string }[] = [
  { mode: "pan", label: "Pan" },
  { mode: "zoom", label: "Zoom" },
];

function CanvasPanel() {
  const wheelMode = useStore((s) => s.settings.wheelMode);
  const linkPreviews = useStore((s) => s.settings.linkPreviews);
  return (
    <>
      <Block title="Scroll wheel" text="What scrolling does on the canvas. Ctrl or ⌘ always zooms.">
        <div role="radiogroup" aria-label="Scroll wheel" className="inline-flex rounded-[9px] bg-well p-0.5">
          {MODES.map(({ mode, label }) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={wheelMode === mode}
              onClick={() => updateSettings({ wheelMode: mode })}
              className={`h-7 rounded-[7px] px-5 font-medium transition-colors ${
                wheelMode === mode ? "bg-tint/[0.12] text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Block>
      <Block
        title="Link previews"
        text="Shows title, text and picture of a website. For that, the address of a new link goes through the server this app comes from, which doesn’t keep it."
      >
        <label className="inline-flex cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            checked={linkPreviews}
            onChange={(event) => updateSettings({ linkPreviews: event.target.checked })}
            className="size-4 accent-ink"
          />
          Load previews for new links
        </label>
      </Block>
      <Block title="Keyboard shortcuts" text="Everything on the canvas has a key.">
        <button type="button" className={BUTTON} onClick={() => setDialog("shortcuts")}>
          Show shortcuts
        </button>
      </Block>
    </>
  );
}

function FolderPanel() {
  const folder = useStore((s) => s.folder);
  const workspaceName = useStore((s) => s.settings.workspaceName);
  return (
    <>
      <Block
        title="Connected folder"
        text="Keeps an up-to-date copy of your workspace as real files on this computer. Claude can read it and add to it if you set that up."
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
      </Block>
      <Block title="Workspace name">
        <NameField
          label="Workspace name"
          value={workspaceName}
          fallback={DEFAULT_SETTINGS.workspaceName}
          onChange={(name) => updateSettings({ workspaceName: name })}
        />
      </Block>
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
          className="flex h-8 min-w-0 flex-1 items-center truncate rounded-[9px] bg-well px-3 ring-1 ring-tint/[0.07] ring-inset max-[440px]:basis-full"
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
      <Block title="Backup" text="One ZIP file with every canvas, image and video.">
        <div className="flex gap-2">
          <button type="button" className={`${BUTTON} flex-1`} disabled={busy} onClick={() => void runExport()}>
            <Download size={15} strokeWidth={1.7} />
            {busy ? "Exporting…" : "Export Backup"}
          </button>
          <button type="button" className={`${BUTTON} flex-1`} onClick={pickBackup}>
            <Upload size={15} strokeWidth={1.7} />
            Import Backup
          </button>
        </div>
      </Block>
      <Block
        title="Storage"
        text={
          folder
            ? `Your workspace is stored in this browser, with a copy in “${folder.name}”.`
            : "Your workspace is stored only in this browser. Clearing its site data deletes it."
        }
      >
        <div className="flex flex-col gap-1">
          <Row label="Used">
            {storage?.quota ? `${formatBytes(storage.usage)} of ${formatBytes(storage.quota)}` : "Not reported"}
          </Row>
          <div className="mt-0.5 mb-1.5 h-[3px] overflow-hidden rounded-full bg-tint/[0.08]">
            <div
              className={`h-full rounded-full ${used > 0.9 ? "bg-bad" : "bg-ink/70"}`}
              style={{ width: `${Math.max(used * 100, 1)}%` }}
            />
          </div>
          <Row label="Safe from browser cleanup">
            {storage?.persisted ? (
              "Yes"
            ) : (
              <button type="button" onClick={protect} className={`${BUTTON} !h-6.5 !px-2.5 text-ink`}>
                Turn on
              </button>
            )}
          </Row>
          <Row label="Works offline">{offline ? "Ready" : "After the next visit"}</Row>
        </div>
      </Block>
    </>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex h-7 items-center justify-between gap-4">
    <span>{label}</span>
    <span className="text-muted tabular-nums">{children}</span>
  </div>
);
