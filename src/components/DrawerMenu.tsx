import { type TouchEvent, useEffect, useRef } from 'react';
import {
  Bell,
  Bookmark,
  Compass,
  Moon,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  Video,
  X,
} from 'lucide-react';
import { APP_ICON_URL, APP_NAME, APP_VERSION } from '../lib/appInfo';
import { useBackHandler } from '../lib/backNavigation';
import type { NavVisibility } from '../lib/statusFormatting';
import type { ActiveView } from '../types/feed';

interface DrawerMenuProps {
  open: boolean;
  onClose: () => void;
  activeView: ActiveView;
  showSavedOnly: boolean;
  enabledFeedsCount: number;
  savedCount: number;
  telegramActiveCount: number;
  youtubeCount?: number;
  amazonCount: number;
  unreadAmazonDropsCount: number;
  unreadNotificationsCount: number;
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenFeed: () => void;
  onOpenSaved: () => void;
  onOpenTelegram: () => void;
  onOpenYouTube?: () => void;
  onOpenAmazon: () => void;
  onOpenAlerts: () => void;
  onOpenSettings: () => void;
  navVisibility?: NavVisibility;
}

export function DrawerMenu({
  open,
  onClose,
  activeView,
  showSavedOnly,
  enabledFeedsCount,
  savedCount,
  telegramActiveCount,
  youtubeCount = 0,
  amazonCount,
  unreadAmazonDropsCount,
  unreadNotificationsCount,
  resolvedTheme,
  onToggleTheme,
  onOpenFeed,
  onOpenSaved,
  onOpenTelegram,
  onOpenYouTube,
  onOpenAmazon,
  onOpenAlerts,
  onOpenSettings,
  navVisibility,
}: DrawerMenuProps) {
  const touchStartXRef = useRef<number | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBackHandler(open, 80, () => {
    onCloseRef.current();
    return true;
  });

  // Escape key close + body scroll lock + focus close button on open
  useEffect(() => {
    if (!open) return;
    const prevOverflow =
      document.body.style.overflow === 'hidden'
        ? ''
        : document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 60);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [open]);

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLElement>) => {
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    if (startX - endX > 65) {
      onClose();
    }
  };

  const navigate = (action: () => void) => {
    onClose();
    action();
  };

  const items: Array<{
    key: string;
    label: string;
    icon: typeof Compass;
    active: boolean;
    count?: number;
    dotColor?: 'emerald' | 'accent';
    dotLabel?: string;
    onClick: () => void;
  }> = [
    {
      key: 'feed',
      label: 'Feed',
      icon: Compass,
      active: activeView === 'feed' && !showSavedOnly,
      onClick: () => navigate(onOpenFeed),
    },
    ...(activeView === 'feed'
      ? [
          {
            key: 'saved',
            label: 'Salvati',
            icon: Bookmark,
            active: showSavedOnly,
            count: savedCount > 0 ? savedCount : undefined,
            onClick: () => navigate(onOpenSaved),
          },
        ]
      : []),
    ...(navVisibility?.telegram !== false
      ? [
          {
            key: 'telegram',
            label: 'Telegram',
            icon: Send,
            active: activeView === 'telegram',
            count: telegramActiveCount > 0 ? telegramActiveCount : undefined,
            onClick: () => navigate(onOpenTelegram),
          },
        ]
      : []),
    ...(onOpenYouTube && navVisibility?.youtube !== false
      ? [
          {
            key: 'youtube',
            label: 'YouTube',
            icon: Video,
            active: activeView === 'youtube',
            count: youtubeCount > 0 ? youtubeCount : undefined,
            onClick: () => navigate(onOpenYouTube),
          },
        ]
      : []),
    ...(navVisibility?.amazon !== false
      ? [
          {
            key: 'amazon',
            label: 'Amazon',
            icon: ShoppingBag,
            active: activeView === 'amazon',
            count: amazonCount > 0 ? amazonCount : undefined,
            dotColor: unreadAmazonDropsCount > 0 ? ('emerald' as const) : undefined,
            dotLabel:
              unreadAmazonDropsCount > 0
                ? `${unreadAmazonDropsCount} prezzi in calo`
                : undefined,
            onClick: () => navigate(onOpenAmazon),
          },
        ]
      : []),
    {
      key: 'alerts',
      label: 'Avvisi',
      icon: Bell,
      active: activeView === 'alerts',
      count: unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
      dotColor: unreadNotificationsCount > 0 ? 'accent' : undefined,
      dotLabel:
        unreadNotificationsCount > 0
          ? `${unreadNotificationsCount} nuovi avvisi`
          : undefined,
      onClick: () => navigate(onOpenAlerts),
    },
    {
      key: 'settings',
      label: 'Opzioni',
      icon: SlidersHorizontal,
      active: activeView === 'settings',
      onClick: () => navigate(onOpenSettings),
    },
  ];

  return (
    <div
      className={`fixed inset-0 z-50 transition-[visibility] duration-200 ${
        open ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
      }`}
      aria-hidden={!open}
    >
      {/* Backdrop scrim */}
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-pal-dark-bg/55 backdrop-blur-xs transition-opacity duration-200 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Slide-out panel */}
      <aside
        role="dialog"
        aria-modal={open ? 'true' : undefined}
        aria-label="Menù di navigazione"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`absolute inset-y-0 left-0 w-[min(84vw,300px)] bg-white dark:bg-pal-dark-card border-r border-pal-lilac/80 dark:border-white/[0.09] shadow-2xl flex flex-col safe-pt safe-pb safe-pl transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3.5 border-b border-pal-lilac/65 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => navigate(onOpenFeed)}
            className="flex items-center gap-3 min-w-0 text-left rounded-xl focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <img
              src={APP_ICON_URL}
              alt={APP_NAME}
              width={40}
              height={40}
              className="h-10 w-10 rounded-xl shadow-xs shrink-0 select-none"
            />
            <div className="min-w-0">
              <p className="font-editorial text-lg font-semibold tracking-tight text-pal-deep dark:text-pal-mist truncate leading-tight">
                {APP_NAME}
              </p>
              <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate font-mono tabular-nums">
                {enabledFeedsCount} {enabledFeedsCount === 1 ? 'sito' : 'siti'}
                {telegramActiveCount > 0 ? ` · ${telegramActiveCount} TG` : ''}
              </p>
            </div>
          </button>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Chiudi menù"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.07] hover:text-pal-deep dark:hover:text-pal-mist transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Items */}
        <nav aria-label="Sezioni principali" className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={`relative w-full flex items-center justify-between gap-3 min-h-[48px] px-3.5 rounded-xl text-sm transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
                  item.active
                    ? 'bg-pal-royal/10 dark:bg-pal-amethyst/18 font-semibold text-pal-royal dark:text-pal-amethyst'
                    : 'font-medium text-pal-body dark:text-pal-dark-body hover:bg-pal-mist dark:hover:bg-white/[0.06] hover:text-pal-deep dark:hover:text-pal-mist'
                }`}
              >
                {item.active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-pal-royal dark:bg-pal-amethyst"
                  />
                )}
                <span className="flex items-center gap-3 min-w-0">
                  <span className="relative shrink-0">
                    <Icon
                      className={`w-5 h-5 ${
                        item.key === 'saved' && item.active ? 'fill-current' : ''
                      }`}
                    />
                    {item.dotColor && (
                      <span
                        aria-label={item.dotLabel}
                        className={`absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-pal-dark-card ${
                          item.dotColor === 'emerald'
                            ? 'bg-emerald-600'
                            : 'bg-pal-royal dark:bg-pal-amethyst'
                        }`}
                      />
                    )}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>

                {item.count !== undefined && (
                  <span className="font-mono tabular-nums text-xs opacity-75 shrink-0">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer utilities */}
        <div className="px-3 pt-2.5 pb-3.5 border-t border-pal-lilac/65 dark:border-white/[0.08] space-y-1.5">
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full flex items-center justify-between gap-3 min-h-[44px] px-3.5 rounded-xl text-sm font-medium text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.06] hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <span className="flex items-center gap-3">
              {resolvedTheme === 'dark' ? (
                <Sun className="w-5 h-5 shrink-0" />
              ) : (
                <Moon className="w-5 h-5 shrink-0" />
              )}
              <span>{resolvedTheme === 'dark' ? 'Tema chiaro' : 'Tema scuro'}</span>
            </span>
          </button>

          <p className="px-3.5 pt-0.5 text-[11px] font-mono tabular-nums text-pal-subtle">
            v{APP_VERSION}
          </p>
        </div>
      </aside>
    </div>
  );
}
