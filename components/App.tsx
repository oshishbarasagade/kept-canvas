"use client";

import { useEffect, useState } from "react";
import { startAppearance } from "@/lib/appearance";
import { clock, today } from "@/lib/dates";
import { watchPlans } from "@/lib/plan-clock";
import { startReminders } from "@/lib/reminders";
import { startFolderSync } from "@/lib/folder-sync";
import { getState, setDialog, toast, useStore } from "@/lib/store";
import { acquireTabLock } from "@/lib/tab-lock";
import { openWorkspace, releaseWorkspace, saver } from "@/lib/workspace";
import { Canvas } from "./Canvas";
import { ContextMenu } from "./ContextMenu";
import { CountdownDialog } from "./CountdownDialog";
import { DatesDialog } from "./DatesDialog";
import { ImportDialog } from "./ImportDialog";
import { BoardDialog, LabelsDialog, PointDialog } from "./ItemDialogs";
import { LinkDialog } from "./LinkDialog";
import { MoneyDialog } from "./MoneyDialog";
import { PlanDialog } from "./PlanDialog";
import { PhotoDialog } from "./PhotoDialog";
import { SearchDialog } from "./SearchDialog";
import { SettingsDialog } from "./SettingsDialog";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { Toasts } from "./Toasts";
import { Sidebar } from "./Toolbar";
import { TopBar } from "./TopBar";
import { loadMissingPreviews } from "@/lib/preview";
import { TrashButton, TrashDialog } from "./TrashDialog";
import { UpcomingDialog } from "./UpcomingDialog";
import { Unsorted } from "./Unsorted";
import { VoiceBar } from "./VoiceBar";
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

/** Time after opening in which a reload for an update goes unnoticed. */
const JUST_OPENED = 8000;

/** Installs the app for offline use and switches to new versions as soon as they are there. */
function startUpdates() {
  const worker = navigator.serviceWorker;
  if (process.env.NODE_ENV !== "production" || !worker) return;
  // On the very first visit, the page is new already.
  let installed = worker.controller !== null;

  const reload = async () => {
    // Nothing may be lost: if saving fails, the old version stays open.
    if (await saver.flush()) location.reload();
  };
  const onChange = () => {
    if (!installed) {
      installed = true;
      return;
    }
    const { editingId, moving, dialog, past } = getState();
    const idle = !editingId && !moving && !dialog && !past.length;
    if (idle && performance.now() < JUST_OPENED) void reload();
    else toast("A new version is ready.", { label: "Reload", run: () => void reload() }, { duration: 600_000 });
  };
  const check = () => {
    if (!document.hidden) void worker.getRegistration().then((r) => r?.update()).catch(() => {});
  };

  worker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  worker.addEventListener("controllerchange", onChange);
  // Tabs that stay open for days look for updates when they are used again.
  document.addEventListener("visibilitychange", check);
  return () => {
    worker.removeEventListener("controllerchange", onChange);
    document.removeEventListener("visibilitychange", check);
  };
}

let firstStart: Promise<Phase> | null = null;

export function App() {
  const [phase, setPhase] = useState<Phase>("loading");

  useEffect(() => {
    firstStart ??= start(false, () => setPhase("elsewhere"));
    void firstStart.then(setPhase);
  }, []);

  useEffect(startUpdates, []);

  useEffect(() => {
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
  const boarding = useStore((s) => s.boarding !== null);
  const pointing = useStore((s) => s.pointing !== null);
  const dating = useStore((s) => s.dating !== null);
  const counting = useStore((s) => s.counting !== null);
  const photoId = useStore((s) => s.photoId);
  const moneyId = useStore((s) => s.moneyId);
  const planId = useStore((s) => s.planId);
  const importing = useStore((s) => s.importing);
  useEffect(watchPlans, []);
  useEffect(startFolderSync, []);
  useEffect(startReminders, []);
  // Tasks become due as time goes by.
  useEffect(() => {
    const check = () => getState().clock !== clock() && useStore.setState({ today: today(), clock: clock() });
    const timer = setInterval(check, 5_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  const canvasId = useStore((s) => s.canvasId);
  useEffect(() => void loadMissingPreviews(canvasId), [canvasId]);
  const title = useStore((s) => s.canvases.find((c) => c.id === s.canvasId)?.name);
  useEffect(() => {
    document.title = `${title} – Kept`;
  }, [title]);

  return (
    <main className="animate-fade">
      <Canvas />
      <TopBar />
      <Sidebar />
      <ZoomControl />
      <TrashButton />
      <Unsorted />
      <VoiceBar />
      <Toasts />
      {dialog === "search" && <SearchDialog onClose={() => setDialog(null)} />}
      {dialog === "upcoming" && <UpcomingDialog onClose={() => setDialog(null)} />}
      {dialog === "settings" && <SettingsDialog onClose={() => setDialog(null)} />}
      {importing && (
        <ImportDialog
          source={importing}
          onClose={() => useStore.setState({ importing: null })}
        />
      )}
      {linking && <LinkDialog />}
      {boarding && <BoardDialog />}
      {pointing && <PointDialog />}
      {dating && <DatesDialog />}
      {counting && <CountdownDialog />}
      {moneyId && <MoneyDialog key={moneyId} id={moneyId} />}
      {planId && <PlanDialog key={planId} id={planId} />}
      {photoId && <PhotoDialog key={photoId} id={photoId} />}
      {dialog === "labels" && <LabelsDialog onClose={() => setDialog(null)} />}
      <ContextMenu />
      {dialog === "trash" && <TrashDialog onClose={() => setDialog(null)} />}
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
