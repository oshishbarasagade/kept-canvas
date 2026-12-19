"use client";

import { useEffect, useState } from "react";
import { startAppearance } from "@/lib/appearance";
import { startFolderSync } from "@/lib/folder-sync";
import { getState, setDialog, useStore } from "@/lib/store";
import { acquireTabLock } from "@/lib/tab-lock";
import { openWorkspace, releaseWorkspace, saver } from "@/lib/workspace";
import { Canvas } from "./Canvas";
import { ImportDialog } from "./ImportDialog";
import { LinkDialog } from "./LinkDialog";
import { SearchDialog } from "./SearchDialog";
import { SettingsDialog } from "./SettingsDialog";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { Toasts } from "./Toasts";
import { Toolbar } from "./Toolbar";
import { TopBar } from "./TopBar";
import { useShortcuts } from "./useShortcuts";
import { ZoomControl } from "./ZoomControl";

type Phase = "loading" | "ready" | "elsewhere" | "failed";

async function start(takeOver: boolean, onLost: () => void): Promise<Phase> {
  try {
    const mine = await acquireTabLock(takeOver, async () => {
      await releaseWorkspace();
      onLost();
    });
    if (!mine) return "elsewhere";
    await openWorkspace();
    // Text is measured with the chosen font, so it has to be there first.
    await startAppearance();
    return "ready";
  } catch (error) {
    console.error(error);
    return "failed";
  }
}

let firstStart: Promise<Phase> | null = null;

export function App() {
  const [phase, setPhase] = useState<Phase>("loading");

  useEffect(() => {
    firstStart ??= start(false, () => setPhase("elsewhere"));
    void firstStart.then(setPhase);
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") {
      navigator.serviceWorker?.register("/sw.js").catch(() => {});
    }
    const saveHidden = () => {
      if (!document.hidden) return;
      saver.flushOnExit();
      void saver.flush();
    };
    const warn = (event: BeforeUnloadEvent) => {
      saver.flushOnExit();
      // Only ask when data would really be lost, not for a save that is about to finish.
      if (getState().saveStatus === "error") event.preventDefault();
    };
    document.addEventListener("visibilitychange", saveHidden);
    window.addEventListener("pagehide", saver.flushOnExit);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("visibilitychange", saveHidden);
      window.removeEventListener("pagehide", saver.flushOnExit);
      window.removeEventListener("beforeunload", warn);
    };
  }, []);

  if (phase === "loading") return null;
  if (phase === "elsewhere") {
    return (
      <Message
        title="Open in another tab"
        text="Your workspace is active in one tab at a time, so nothing gets overwritten."
        action="Use it here"
        onAction={async () => setPhase(await start(true, () => setPhase("elsewhere")))}
      />
    );
  }
  if (phase === "failed") {
    return (
      <Message
        title="Storage isn’t available"
        text="Kept stores your workspace in this browser, but the browser is blocking it. This can happen in private windows or when site data is turned off."
        action="Try again"
        onAction={() => location.reload()}
      />
    );
  }
  return <Workspace />;
}

function Workspace() {
  useShortcuts();
  const dialog = useStore((s) => s.dialog);
  const linking = useStore((s) => s.linking !== null);
  const importing = useStore((s) => s.importing);
  useEffect(startFolderSync, []);
  const title = useStore((s) => s.canvases.find((c) => c.id === s.canvasId)?.name);
  useEffect(() => {
    document.title = `${title} – Kept`;
  }, [title]);

  return (
    <main className="animate-fade">
      <Canvas />
      <TopBar />
      <Toolbar />
      <ZoomControl />
      <Toasts />
      {dialog === "search" && <SearchDialog onClose={() => setDialog(null)} />}
      {dialog === "settings" && <SettingsDialog onClose={() => setDialog(null)} />}
      {importing && (
        <ImportDialog
          source={importing}
          onClose={() => useStore.setState({ importing: null })}
        />
      )}
      {linking && <LinkDialog />}
      {dialog === "shortcuts" && <ShortcutsDialog onClose={() => setDialog(null)} />}
    </main>
  );
}

function Message(p: { title: string; text: string; action: string; onAction: () => void }) {
  return (
    <main className="animate-fade grid h-dvh place-items-center p-8 text-center">
      <div className="flex max-w-[320px] flex-col items-center">
        <h1 className="text-[calc(15px*var(--text))] font-semibold">{p.title}</h1>
        <p className="mt-2 leading-5 text-muted">{p.text}</p>
        <button
          type="button"
          onClick={p.onAction}
          className="mt-6 h-9 rounded-[10px] bg-ink px-4 font-medium text-on-ink transition-opacity hover:opacity-90"
        >
          {p.action}
        </button>
      </div>
    </main>
  );
}
