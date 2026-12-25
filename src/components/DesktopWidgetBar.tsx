import { useEffect, useState } from 'react';
import { Maximize2, Minimize2, Minus, Pin, PinOff, X } from 'lucide-react';
import { APP_ICON_URL, APP_NAME } from '../lib/appInfo';
import type { FeedMiaoDesktopState } from '../types/desktop';

export function DesktopWidgetBar() {
  const bridge = typeof window !== 'undefined' ? window.FeedMiaoDesktop : undefined;
  const [state, setState] = useState<FeedMiaoDesktopState>({
    alwaysOnTop: false,
    expanded: false,
    autoStart: false,
  });

  useEffect(() => {
    if (!bridge) return;
    let active = true;
    void bridge
      .getState()
      .then((initial) => {
        if (active && initial) setState(initial);
      })
      .catch(() => {});
    const unsubscribe = bridge.onStateChanged((next) => {
      if (active && next) setState(next);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [bridge]);

  if (!bridge) return null;

  return (
    <div
      role="banner"
      aria-label="Controlli finestra widget"
      className="desktop-drag sticky top-0 z-50 h-[34px] px-2.5 flex items-center justify-between gap-2 bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md border-b border-pal-lilac/55 dark:border-white/[0.08] select-none"
    >
      <div className="flex items-center gap-2 min-w-0">
        <img
          src={APP_ICON_URL}
          alt={APP_NAME}
          width={16}
          height={16}
          className="h-4 w-4 rounded-sm shrink-0 pointer-events-none"
        />
        <span className="text-[11px] font-semibold tracking-tight text-pal-deep dark:text-pal-mist truncate">
          {APP_NAME}
        </span>
      </div>

      <div className="desktop-no-drag flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={() =>
            void bridge
              .togglePin()
              .then(setState)
              .catch(() => {})
          }
          aria-pressed={state.alwaysOnTop}
          aria-label={
            state.alwaysOnTop
              ? 'Disattiva sempre in primo piano'
              : 'Mantieni sempre in primo piano'
          }
          title={
            state.alwaysOnTop
              ? 'Sempre in primo piano (attivo)'
              : 'Sempre in primo piano'
          }
          className={`inline-flex items-center justify-center h-[26px] w-[26px] rounded-md transition-colors ${
            state.alwaysOnTop
              ? 'bg-pal-royal/15 text-pal-royal dark:bg-pal-amethyst/25 dark:text-pal-amethyst'
              : 'text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-white/[0.08] hover:text-pal-deep dark:hover:text-pal-mist'
          }`}
        >
          {state.alwaysOnTop ? (
            <Pin className="w-3.5 h-3.5" />
          ) : (
            <PinOff className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() =>
            void bridge
              .toggleExpand()
              .then(setState)
              .catch(() => {})
          }
          aria-pressed={state.expanded}
          aria-label={
            state.expanded ? 'Torna a modalità widget' : 'Espandi finestra'
          }
          title={state.expanded ? 'Modalità widget compatta' : 'Espandi finestra'}
          className="inline-flex items-center justify-center h-[26px] w-[26px] rounded-md text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-white/[0.08] hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
        >
          {state.expanded ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => void bridge.minimize().catch(() => {})}
          aria-label="Riduci a icona"
          title="Riduci a icona"
          className="inline-flex items-center justify-center h-[26px] w-[26px] rounded-md text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-white/[0.08] hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => void bridge.hide().catch(() => {})}
          aria-label="Nascondi nella barra di sistema"
          title="Nascondi vicino all'orologio"
          className="inline-flex items-center justify-center h-[26px] w-[26px] rounded-md text-pal-muted dark:text-pal-lilac hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
