/** An explicit OS/browser offline indication is different from a remote failure. */
export class OfflineError extends Error {
  constructor() { super('Connessione assente (offline). I contenuti già salvati restano disponibili.'); this.name = 'OfflineError'; }
}
export function isNetworkOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}
export function assertNetworkOnline(): void {
  if (!isNetworkOnline()) throw new OfflineError();
}

/** Foreground-only timer. Offline periods do not advance the last successful attempt
 * or wake the app periodically. Reconnection is debounced and runs once. */
export function createForegroundRefreshScheduler(options: {
  intervalMs: number;
  now: () => number;
  lastAttempt: () => number;
  visible: () => boolean;
  online: () => boolean;
  refresh: () => void;
  checkAmazon: () => void;
  setTimer: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  clearTimer: (id: ReturnType<typeof setTimeout>) => void;
}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reconnectPending = !options.online();
  let stopped = false;
  const cancel = () => { if (timer !== undefined) options.clearTimer(timer); timer = undefined; };
  const eligible = () => !stopped && options.visible() && options.online();
  const due = () => options.now() - options.lastAttempt() >= options.intervalMs;
  const schedule = () => {
    cancel();
    if (!eligible()) return;
    timer = options.setTimer(tick, reconnectPending ? 1500 : Math.max(500, options.intervalMs - (options.now() - options.lastAttempt())));
  };
  function tick() {
    timer = undefined;
    if (!eligible()) { if (!options.online()) reconnectPending = true; return; }
    if (reconnectPending || due()) { reconnectPending = false; options.refresh(); }
    options.checkAmazon();
    schedule();
  }
  return {
    start: schedule,
    offline() { reconnectPending = true; cancel(); },
    online() { schedule(); },
    visibility() {
      if (!options.online()) reconnectPending = true;
      if (eligible() && !reconnectPending) {
        if (due()) options.refresh();
        options.checkAmazon();
      }
      schedule();
    },
    stop() { stopped = true; cancel(); },
  };
}
