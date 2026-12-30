import { Bell, Bookmark, Home, Layers, Menu, Trophy } from 'lucide-react';
import type { ActiveView } from '../types/feed';

interface BottomNavV2Props {
  activeView: ActiveView;
  unreadAlertsCount: number;
  unreadDropsCount: number;
  onSelect: (view: 'today' | 'feed' | 'sources' | 'saved' | 'alerts' | 'quest') => void;
}

const TABS: ReadonlyArray<{
  id: 'today' | 'feed' | 'sources' | 'saved' | 'alerts' | 'quest';
  label: string;
  Icon: typeof Home;
}> = [
  { id: 'today', label: 'Oggi', Icon: Home },
  { id: 'feed', label: 'Feed', Icon: Menu },
  { id: 'sources', label: 'Seguiti', Icon: Layers },
  ...(import.meta.env.VITE_FEEDMIAO_PREMIUM_BETA==='true' ? [{ id:'alerts' as const,label:'Avvisi',Icon:Bell },{id:'quest' as const,label:'MiaoQuest',Icon:Trophy}] : [{id:'saved' as const,label:'Salvati',Icon:Bookmark},{id:'alerts' as const,label:'Avvisi',Icon:Bell}]),
];

export function BottomNavV2({
  activeView,
  unreadAlertsCount,
  unreadDropsCount,
  onSelect,
}: BottomNavV2Props) {
  const resolvedTab: 'today' | 'feed' | 'sources' | 'saved' | 'alerts' | 'quest' | null =
    (activeView === 'today' || activeView === 'readingStats')
      ? 'today'
      : activeView === 'feed' || (activeView === 'saved' && import.meta.env.VITE_FEEDMIAO_PREMIUM_BETA==='true')
        ? 'feed'
        : activeView === 'sources' ||
            activeView === 'telegram' ||
            activeView === 'youtube' ||
            activeView === 'amazon'
          ? 'sources'
          : activeView === 'saved'
            ? 'saved'
            : activeView === 'quest' ? 'quest' : (activeView === 'alerts' || activeView === 'digest')
              ? 'alerts'
              : null;

  return (
    <nav
      aria-label="Navigazione principale"
      className="fixed bottom-0 inset-x-0 z-30 bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-lg border-t border-black/[0.06] dark:border-white/[0.07] safe-pb safe-px"
    >
      <div className="max-w-xl mx-auto grid grid-cols-5 items-center gap-1 px-2 py-2">
        {TABS.map(({ id, label, Icon }) => {
          const isActive = resolvedTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[50px] rounded-2xl gap-0.5 text-[11px] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
                isActive
                  ? 'fm-nav-selected bg-[#E9DDFB] dark:bg-[#CFAFF6] text-[#28124D] dark:text-[#1A1026] font-semibold'
                  : 'text-pal-muted dark:text-[#CFC8DA] hover:text-pal-deep dark:hover:text-white font-medium'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon
                  className={`w-[21px] h-[21px] ${
                    isActive && (id === 'saved' || id === 'alerts') ? 'fill-current' : ''
                  }`}
                  strokeWidth={isActive ? 2.2 : 1.85}
                />
                {id === 'alerts' && unreadAlertsCount > 0 && (
                  <span
                    aria-label={`${unreadAlertsCount} nuovi avvisi`}
                    className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9.5px] font-bold leading-none flex items-center justify-center tabular-nums ${
                      isActive
                        ? 'bg-[#28124D] text-white dark:bg-[#1A1026] dark:text-[#E9DDFB]'
                        : 'bg-pal-royal text-white dark:bg-[#CFAFF6] dark:text-[#1A1026]'
                    }`}
                  >
                    {unreadAlertsCount > 9 ? '9+' : unreadAlertsCount}
                  </span>
                )}
                {id === 'sources' && unreadDropsCount > 0 && (
                  <span
                    aria-label={`${unreadDropsCount} prezzi in calo`}
                    className="absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-full bg-[#4CCB70] ring-2 ring-pal-mist dark:ring-pal-dark-bg"
                  />
                )}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
