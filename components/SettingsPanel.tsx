import { type ReactNode, useEffect, useState } from "react";
import { toast, updateSettings, useStore } from "@/lib/store";
import type { WheelMode } from "@/lib/types";
import { requestPersistence, storageInfo } from "@/lib/workspace";

const MODES: { mode: WheelMode; label: string }[] = [
  { mode: "pan", label: "Pan" },
  { mode: "zoom", label: "Zoom" },
];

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

export function SettingsPanel() {
  const wheelMode = useStore((s) => s.settings.wheelMode);
  const status = useStore((s) => s.saveStatus);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof storageInfo>> | null>(null);
  const offline = !!navigator.serviceWorker?.controller;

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

  const used = storage?.quota ? Math.min(1, storage.usage / storage.quota) : 0;

  return (
    <div className="text-[12.5px]">
      <div className="flex flex-col gap-1 p-3.5">
        <Row label="Scroll wheel">
          <div role="radiogroup" aria-label="Scroll wheel" className="flex rounded-[8px] bg-black/25 p-0.5">
            {MODES.map(({ mode, label }) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={wheelMode === mode}
                onClick={() => updateSettings({ wheelMode: mode })}
                className={`h-6 rounded-[6px] px-3 font-medium transition-colors ${
                  wheelMode === mode ? "bg-white/[0.12] text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Row>
      </div>
      <div className="flex flex-col gap-1 border-t border-line p-3.5">
        <Row label="Storage">
          <span className="text-muted tabular-nums">
            {storage?.quota
              ? `${formatBytes(storage.usage)} of ${formatBytes(storage.quota)}`
              : "Not reported"}
          </span>
        </Row>
        <div className="mt-0.5 mb-1.5 h-[3px] overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className={`h-full rounded-full ${used > 0.9 ? "bg-bad" : "bg-ink/70"}`}
            style={{ width: `${Math.max(used * 100, 1)}%` }}
          />
        </div>
        <Row label="Safe from browser cleanup">
          {storage?.persisted ? (
            <span className="text-muted">Yes</span>
          ) : (
            <button
              type="button"
              onClick={protect}
              className="h-6 rounded-[6px] bg-white/[0.09] px-2.5 font-medium transition-colors hover:bg-white/[0.15]"
            >
              Turn on
            </button>
          )}
        </Row>
        <Row label="Works offline">
          <span className="text-muted">{offline ? "Ready" : "After the next visit"}</span>
        </Row>
      </div>
      <p className="border-t border-line px-3.5 py-3 text-[11.5px] leading-[17px] text-muted">
        Everything is stored only in this browser. Clearing its site data deletes the workspace, so
        export a backup now and then.
      </p>
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex h-7 items-center justify-between gap-4">
    <span className="font-medium">{label}</span>
    {children}
  </div>
);
