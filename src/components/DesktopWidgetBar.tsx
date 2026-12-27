import { useEffect, useMemo, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Minus,
  Pin,
  PinOff,
  RefreshCw,
  X,
} from 'lucide-react';
import { AppIcon } from './FeedMiaoLogo';
import type { FeedMiaoDesktopState } from '../types/desktop';
import {
  WIDGET_CONFIG_CHANGED_EVENT,
  WIDGET_QUICK_ACTIONS,
  getVisibleQuickActions,
  readWidgetConfig,
  type WidgetConfig,
  type WidgetQuickActionId,
} from '../lib/widgetSettings';
import { renderWidgetQuickActionIcon } from './SettingsWidgetView';

interface DesktopWidgetBarProps {
  lastUpdated?: Date | null;
  loadingFeeds?: boolean;
  onQuickAction?: (action: WidgetQuickActionId) => void;
}

export function DesktopWidgetBar({
  lastUpdated,
  loadingFeeds = false,
  onQuickAction,
}: DesktopWidgetBarProps) {
  const bridge = typeof window !== 'undefined' ? window.FeedMiaoDesktop : undefined;
  const [state, setState] = useState<FeedMiaoDesktopState>({
    alwaysOnTop: true,
    expanded: false,
    autoStart: false,
  });
  const [widgetConfig, setWidgetConfig] = useState<WidgetConfig>(() =>
    readWidgetConfig('default')
  );

  useEffect(() => {
    if (!bridge) return;
    let active = true;
    bridge
      .getState()
      .then((s) => {
        if (active && s) setState(s);
      })
      .catch(() => {});
    const unsubscribe = bridge.onStateChanged((s) => {
      if (s) setState(s);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [bridge]);

  useEffect(() => {
    const syncCfg = () => {
      const latest = readWidgetConfig('default');
      setWidgetConfig(latest);
      if (bridge?.setOpacity) {
        void bridge.setOpacity(latest.opacity / 100);
      }
    };
    syncCfg();
    window.addEventListener(WIDGET_CONFIG_CHANGED_EVENT, syncCfg);
    window.addEventListener('storage', syncCfg);
    return () => {
      window.removeEventListener(WIDGET_CONFIG_CHANGED_EVENT, syncCfg);
      window.removeEventListener('storage', syncCfg);
    };
  }, [bridge]);

  const visibleQuickActions = useMemo(() => {
    if (!widgetConfig.showQuickActions) return [];
    const layoutBucket = state.expanded ? '4x4' : '4x2';
    return getVisibleQuickActions(widgetConfig.quickActions, layoutBucket, state.expanded);
  }, [widgetConfig.showQuickActions, widgetConfig.quickActions, state.expanded]);

  const syncClock = useMemo(() => {
    if (!lastUpdated) return '';
    return lastUpdated.toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [lastUpdated]);

  if (!bridge?.isDesktop) return null;

  return (
    <div className="sticky top-0 z-50 select-none bg-white/95 dark:bg-pal-dark-bg/95 backdrop-blur-md border-b border-pal-lilac/60 dark:border-white/[0.08]">
      {/* FeedMiao 2.0 signature multicolor top accent bar */}
      <div className="h-[3px] w-full pastel-ribbon" aria-hidden="true" />

      {/* Draggable Minimal Editorial title bar */}
      <div className="desktop-drag h-[36px] px-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <AppIcon
            width={18}
            height={18}
            className="w-[18px] h-[18px] shrink-0 select-none"
          />
          <span className="font-editorial text-[12.5px] font-bold tracking-tight text-pal-deep dark:text-pal-mist truncate">
            FeedMiao
          </span>
          {syncClock && (
            <span className="text-[10.5px] text-pal-muted dark:text-pal-lilac/75 tabular-nums truncate">
              · {syncClock}
            </span>
          )}
        </div>

        <div className="desktop-no-drag flex items-center gap-0.5 shrink-0">
          {onQuickAction && (
            <button
              type="button"
              onClick={() => onQuickAction('refresh')}
              title="Aggiorna contenuti"
              aria-label="Aggiorna contenuti"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-pal-royal dark:text-pal-amethyst hover:bg-pal-mist dark:hover:bg-white/[0.08] transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingFeeds ? 'animate-spin' : ''}`}
                strokeWidth={1.9}
              />
            </button>
          )}
          <button
            type="button"
            onClick={() => void bridge.togglePin()}
            title={state.alwaysOnTop ? 'Sblocca da primo piano' : 'Mantieni in primo piano'}
            aria-label={state.alwaysOnTop ? 'Sblocca da primo piano' : 'Mantieni in primo piano'}
            className={`h-7 w-7 inline-flex items-center justify-center rounded-md transition-colors ${
              state.alwaysOnTop
                ? 'text-pal-royal dark:text-pal-amethyst bg-pal-royal/10 dark:bg-pal-amethyst/20'
                : 'text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.08]'
            }`}
          >
            {state.alwaysOnTop ? (
              <Pin className="w-3.5 h-3.5" strokeWidth={1.9} />
            ) : (
              <PinOff className="w-3.5 h-3.5" strokeWidth={1.9} />
            )}
          </button>
          <button
            type="button"
            onClick={() => void bridge.toggleExpand()}
            title={state.expanded ? 'Riduci a widget compatto' : 'Espandi finestra'}
            aria-label={state.expanded ? 'Riduci a widget compatto' : 'Espandi finestra'}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.08] transition-colors"
          >
            {state.expanded ? (
              <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.9} />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.9} />
            )}
          </button>
          <button
            type="button"
            onClick={() => void bridge.minimize()}
            title="Riduci a icona"
            aria-label="Riduci a icona"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.08] transition-colors"
          >
            <Minus className="w-3.5 h-3.5" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={() => void bridge.hide()}
            title="Nascondi nella barra di sistema"
            aria-label="Nascondi nella barra di sistema"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-pal-muted dark:text-pal-lilac hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.9} />
          </button>
        </div>
      </div>

      {/* Customizable Quick Actions strip (adapts cleanly to compact vs expanded Windows widget) */}
      {onQuickAction && visibleQuickActions.length > 0 && (
        <div className="desktop-no-drag px-2 py-1 border-t border-pal-lilac/40 dark:border-white/[0.06] flex items-center justify-around gap-1">
          {visibleQuickActions.map((actionId) => {
            const meta = WIDGET_QUICK_ACTIONS.find((a) => a.id === actionId);
            const label = meta?.shortLabel ?? actionId;
            return (
              <button
                key={actionId}
                type="button"
                onClick={() => onQuickAction(actionId)}
                title={meta?.label ?? label}
                aria-label={meta?.label ?? label}
                className="flex-1 min-w-0 min-h-[32px] px-1.5 py-1 rounded-lg flex items-center justify-center gap-1.5 text-pal-royal dark:text-pal-amethyst hover:bg-pal-mist dark:hover:bg-white/[0.06] transition-colors"
              >
                {renderWidgetQuickActionIcon(actionId, 'w-3.5 h-3.5 shrink-0')}
                {state.expanded && (
                  <span className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac truncate">
                    {label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
