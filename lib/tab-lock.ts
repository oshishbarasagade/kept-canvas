const LOCK = "kept-workspace";
const CHANNEL = "kept-tabs";

/**
 * Lets only one tab edit the workspace, so two tabs can never overwrite each other.
 * `onLost` runs when another tab takes over and must store pending changes.
 */
export async function acquireTabLock(takeOver: boolean, onLost: () => Promise<unknown>): Promise<boolean> {
  if (!navigator.locks) return true;
  const channel = new BroadcastChannel(CHANNEL);
  if (takeOver) channel.postMessage("take-over");

  const request = (options: LockOptions) =>
    new Promise<boolean>((resolve) => {
      let granted = false;
      navigator.locks
        .request(LOCK, options, (lock) => {
          if (!lock) return;
          granted = true;
          resolve(true);
          return new Promise<void>((release) => {
            channel.onmessage = async (event) => {
              if (event.data !== "take-over") return;
              channel.onmessage = null;
              await onLost();
              release();
            };
          });
        })
        // Rejects on timeout, or when a tab that did not answer is overruled.
        .catch(() => {
          if (granted) void onLost();
          else resolve(false);
        });
    });

  // A tab that was just closed or reloaded can hold its lock for a moment longer.
  if (!takeOver) return request({ signal: AbortSignal.timeout(1500) });

  // Give the other tab time to save before its lock is taken by force.
  const polite = await new Promise<boolean>((resolve) => {
    const signal = AbortSignal.timeout(2500);
    navigator.locks
      .request(LOCK, { signal }, () => resolve(true))
      .catch(() => resolve(false));
  });
  return request(polite ? {} : { steal: true });
}
