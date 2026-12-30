import { useMemo, useState, type ReactNode } from 'react';
import { Rss, Send, Youtube, ShoppingBag, type LucideIcon } from 'lucide-react';
import { FollowedHubContext } from './FollowedHubContext';
import type { FeedSource } from '../types/feed';
import { MainSectionHeader } from './MainSectionHeader';

export type SourcesHubTab = 'rss' | 'telegram' | 'youtube' | 'amazon';

interface SourcesHubViewProps {
  activeTab: SourcesHubTab;
  onChangeTab: (tab: SourcesHubTab) => void;
  feeds: readonly FeedSource[];
  telegramCount: number;
  youtubeCount: number;
  amazonCount: number;
  unreadDropsCount: number;
  renderRss: () => ReactNode;
  renderTelegram: () => ReactNode;
  renderYouTube: () => ReactNode;
  renderAmazon: () => ReactNode;
}

const TAB_ITEMS: ReadonlyArray<{
  id: SourcesHubTab;
  label: string;
  icon: LucideIcon;
}> = [
  { id: 'rss', icon: Rss, label: 'RSS' },
  { id: 'telegram', icon: Send, label: 'Telegram' },
  { id: 'youtube', icon: Youtube, label: 'YouTube' },
  { id: 'amazon', icon: ShoppingBag, label: 'Amazon' },
];

export function SourcesHubView({
  activeTab,
  onChangeTab,
  feeds,
  telegramCount,
  youtubeCount,
  amazonCount,
  unreadDropsCount,
  renderRss,
  renderTelegram,
  renderYouTube,
  renderAmazon,
}: SourcesHubViewProps) {
  const visibleTabs = TAB_ITEMS;
  const [actions,setActions] = useState<HTMLDivElement|null>(null);
  const [search,setSearch] = useState<HTMLDivElement|null>(null);
  const slots = useMemo(()=>({actions,search}),[actions,search]);

  const resolvedTab: SourcesHubTab = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : 'rss';

  const countFor = (id: SourcesHubTab) => {
    if (id === 'rss') return feeds.length;
    if (id === 'telegram') return telegramCount;
    if (id === 'youtube') return youtubeCount;
    return amazonCount;
  };

  return (
    <FollowedHubContext.Provider value={slots}>
    <div data-followed-hub className="space-y-2 pb-2 max-w-3xl mx-auto">
      <div className="space-y-2.5">
        <MainSectionHeader title="Seguiti" actions={<div ref={setActions} data-followed-header-actions className="flex items-center" />} />

        {/* Segmented Hub Tabs */}
        <div role="group" data-no-pull-refresh aria-label="Tipo di fonte seguita" className="fm-source-tabs grid grid-cols-4 gap-0.5 p-0.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/50 dark:border-white/10">
          {visibleTabs.map(({ id, label, icon: Icon }) => {
            const isActive = resolvedTab === id;
            const count = countFor(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTab(id)}
                aria-pressed={isActive}
                aria-label={label+', '+count+' seguiti'+(id==='amazon'&&unreadDropsCount>0?', '+unreadDropsCount+' cali di prezzo':'')}
                className={`relative flex flex-wrap items-center justify-center gap-1 min-h-[40px] px-0.5 rounded-lg text-xs font-semibold min-w-0 transition-colors ${
                  isActive
                    ? 'fm-nav-selected bg-pal-lilac/70 dark:bg-pal-amethyst/25 text-pal-royal dark:text-pal-mist'
                    : 'text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="wrap-anywhere max-w-full">{label}</span>
                {id === 'amazon' && unreadDropsCount > 0 && (
                  <span
                    aria-label={`${unreadDropsCount} cali di prezzo`}
                    className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#4CCB70]"
                  />
                )}
              </button>
            );
          })}
        </div>


      </div>

      <div ref={setSearch} data-followed-search-slot className="empty:hidden" />
      <div>
        {resolvedTab === 'rss' && renderRss()}
        {resolvedTab === 'telegram' && renderTelegram()}
        {resolvedTab === 'youtube' && renderYouTube()}
        {resolvedTab === 'amazon' && renderAmazon()}
      </div>
    </div>
    </FollowedHubContext.Provider>
  );
}
