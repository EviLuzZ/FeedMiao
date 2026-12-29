import type { ReactNode } from 'react';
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
}> = [
  { id: 'rss', label: 'RSS' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'amazon', label: 'Amazon' },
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
    <div className="space-y-3 pb-2">
      <div className="space-y-3">
        <MainSectionHeader title="Seguiti" />

        {/* Segmented Hub Tabs */}
        <div role="group" aria-label="Tipo di fonte seguita" className="fm-source-tabs grid grid-cols-4 gap-1.5 pb-0.5">
          {visibleTabs.map(({ id, label }) => {
            const isActive = resolvedTab === id;
            const count = countFor(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTab(id)}
                aria-pressed={isActive}
                aria-label={label+', '+count+' seguiti'}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] px-1 rounded-xl text-xs font-semibold min-w-0 transition-colors ${
                  isActive
                    ? 'fm-nav-selected bg-[#E9DDFB] dark:bg-[#D2B2F8] text-[#28124D] dark:text-[#1A1026]'
                    : 'bg-white dark:bg-[#1F1926] border border-black/[0.08] dark:border-white/[0.1] text-pal-deep dark:text-[#ECE6F6] hover:border-pal-amethyst/45'
                }`}
              >
                <span className="break-words max-w-full">{label}</span>
                <span className="text-[11.5px] opacity-75 tabular-nums">{count}</span>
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

      <div>
        {resolvedTab === 'rss' && renderRss()}
        {resolvedTab === 'telegram' && renderTelegram()}
        {resolvedTab === 'youtube' && renderYouTube()}
        {resolvedTab === 'amazon' && renderAmazon()}
      </div>
    </div>
  );
}
