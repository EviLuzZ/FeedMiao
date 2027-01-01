import { useMemo, useState, type ReactNode } from 'react';
import { Rss, Send, Youtube, type LucideIcon } from 'lucide-react';
import { FollowedHubContext } from './FollowedHubContext';
import type { FeedSource } from '../types/feed';
import {sectionTabsClass,sectionTabClass} from './SectionControls';
import { MainSectionHeader } from './MainSectionHeader';

export type SourcesHubTab = 'rss' | 'telegram' | 'youtube';

interface SourcesHubViewProps {
  activeTab: SourcesHubTab;
  onChangeTab: (tab: SourcesHubTab) => void;
  feeds: readonly FeedSource[];
  telegramCount: number;
  youtubeCount: number;
  renderRss: () => ReactNode;
  renderTelegram: () => ReactNode;
  renderYouTube: () => ReactNode;
}

const TAB_ITEMS: ReadonlyArray<{
  id: SourcesHubTab;
  label: string;
  icon: LucideIcon;
}> = [
  { id: 'rss', icon: Rss, label: 'RSS' },
  { id: 'telegram', icon: Send, label: 'Telegram' },
  { id: 'youtube', icon: Youtube, label: 'YouTube' },
];

export function SourcesHubView({
  activeTab,
  onChangeTab,
  feeds,
  telegramCount,
  youtubeCount,
  renderRss,
  renderTelegram,
  renderYouTube,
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
    return youtubeCount;
  };

  return (
    <FollowedHubContext.Provider value={slots}>
    <div data-followed-hub className="space-y-2 pb-2 max-w-3xl mx-auto">
      <div className="space-y-2.5">
        <MainSectionHeader title="Seguiti" actions={<div ref={setActions} data-followed-header-actions className="flex items-center" />} />

        {/* Segmented Hub Tabs */}
        <div role="group" data-no-pull-refresh aria-label="Tipo di fonte seguita" className={sectionTabsClass.replace('grid-cols-4','grid-cols-3')}>
          {visibleTabs.map(({ id, label, icon: Icon }) => {
            const isActive = resolvedTab === id;
            const count = countFor(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTab(id)}
                aria-pressed={isActive}
                aria-label={label+', '+count+' seguiti'}
                className={sectionTabClass(isActive)}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="wrap-anywhere max-w-full">{label}</span>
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
      </div>
    </div>
    </FollowedHubContext.Provider>
  );
}
