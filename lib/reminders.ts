import { describeDue } from "./dates";
import { getState, setDialog, toast, useStore } from "./store";
import { remindsAt } from "./todo";
import { goToElement, openTasks, type Task } from "./workspace";

/** Up to when reminders were shown. Those that came while Kept was closed follow at the next start. */
const KEY = "kept-reminded";
const OLDEST = 7 * 86_400_000;

/** Shows a message of the system. Phones only allow that through the service worker. */
export async function notify(title: string, body: string, open: () => void) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const options = { body, icon: "/icons/icon-192.png", tag: title };
  try {
    const shown = new Notification(title, options);
    shown.onclick = () => {
      window.focus();
      shown.close();
      open();
    };
  } catch {
    const worker = await navigator.serviceWorker?.getRegistration();
    await worker?.showNotification(title, options).catch(() => {});
  }
}

function remind(tasks: Task[]) {
  const { today, clock } = getState();
  const [first] = tasks;
  if (!first) return;
  const single = tasks.length === 1;
  const title = single ? first.item.text : `${tasks.length} tasks need you`;
  const body = single
    ? describeDue(first.item.due!, first.item.time, today, clock).text
    : tasks.map(({ item }) => item.text).join(", ");
  const open = () => (single ? void goToElement(first.el) : setDialog("upcoming"));
  toast(single ? `${title}: ${body}` : title, { label: "Show", run: open }, { duration: 600_000 });
  void notify(title, body, open);
}

async function check() {
  const now = Date.now();
  const last = Math.max(Number(localStorage.getItem(KEY)) || now, now - OLDEST);
  const due = (await openTasks()).filter(({ item }) => {
    const at = remindsAt(item);
    return at !== null && at > last && at <= now;
  });
  localStorage.setItem(KEY, String(now));
  remind(due);
}

/** Reminds of tasks for as long as the app is open. */
export function startReminders() {
  let queue = Promise.resolve();
  const run = () => (queue = queue.then(check).catch(console.warn));
  run();
  return useStore.subscribe((state, before) => {
    if (state.clock !== before.clock || state.today !== before.today) run();
  });
}

export const canNotify = () => ("Notification" in window ? Notification.permission : "denied");
