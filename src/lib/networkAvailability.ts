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
export function createForegroundRefreshScheduler<TimerHandle>(options: {
  intervalMs: number;
  now: () => number;
  lastAttempt: () => number;
  visible: () => boolean;
  online: () => boolean;
  refresh: () => void;
  checkAmazon: () => void;
  /** Optional independent deadlines: no news timer if only Amazon is enabled. */
  hasNewsWork?: () => boolean;
  nextAmazonAt?: () => number | null;
  onWake?: (kind: "news"|"amazon"|"reconnect") => void;
  setTimer: (callback: () => void, delay: number) => TimerHandle;
  clearTimer: (id: TimerHandle) => void;
}) {
  // Timer callbacks may be native Web APIs: never invoke them with options as their receiver.
  const {setTimer,clearTimer}=options;
  let timer: TimerHandle | undefined;
  let reconnectPending = !options.online();
  let stopped = false;
  const cancel = () => { if (timer !== undefined) clearTimer(timer); timer = undefined; };
  const eligible = () => !stopped && options.visible() && options.online();
  const hasNews = () => options.hasNewsWork?.() ?? true;
  const due = () => hasNews() && options.now() - options.lastAttempt() >= options.intervalMs;
  const amazonDue = () => {
    if (!options.nextAmazonAt) return true;
    const at = options.nextAmazonAt();
    return at !== null && at <= options.now();
  };
  const runNews = () => { options.onWake?.('news'); options.refresh(); };
  const runAmazon = () => { if(amazonDue()){options.onWake?.('amazon');options.checkAmazon();} };
  const schedule = () => {
    cancel();
    if (!eligible()) return;
    const delays:number[]=[];
    if(hasNews())delays.push(options.intervalMs-(options.now()-options.lastAttempt()));
    const nextAmazon=options.nextAmazonAt?.();
    if(nextAmazon!==null&&nextAmazon!==undefined)delays.push(nextAmazon-options.now());
    if(reconnectPending&&(hasNews()||nextAmazon!==null&&nextAmazon!==undefined))delays.push(1500);
    if(!delays.length)return;
    const delay=reconnectPending?1500:Math.max(500,Math.min(...delays));
    timer=setTimer(tick,delay);
  };
  function tick() {
    timer=undefined;
    if(!eligible()){if(!options.online())reconnectPending=true;return;}
    const reconnect=reconnectPending;
    reconnectPending=false;
    if(reconnect)options.onWake?.('reconnect');
    if(hasNews()&&(reconnect||due()))runNews();
    runAmazon();
    schedule();
  }
  return {
    start: schedule,
    offline() { reconnectPending = true; cancel(); },
    online() { schedule(); },
    visibility() {
      if (!options.online()) reconnectPending = true;
      if (eligible() && !reconnectPending) {
        if (due()) runNews();
        runAmazon();
      }
      schedule();
    },
    stop() { stopped = true; cancel(); },
  };
}
