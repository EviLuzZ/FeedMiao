import type { ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { summarizeFeedHealth } from '../lib/dashboardPrefs';
import type { NavVisibility } from '../lib/statusFormatting';
import type { FeedFetchStatus, FeedSource } from '../types/feed';
import { AppIcon } from './FeedMiaoLogo';

export type SourcesHubTab = 'rss' | 'telegram' | 'youtube' | 'amazon';

interface SourcesHubViewProps {
  activeTab: SourcesHubTab;
  onChangeTab: (tab: SourcesHubTab) => void;
  navVisibility?: NavVisibility;
  feeds: readonly FeedSource[];
  feedStatuses: Record<string, FeedFetchStatus>;
  telegramCount: number;
  youtubeCount: number;
  amazonCount: number;
  unreadDropsCount: number;
  onRetryFeeds: () => void;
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
  navVisibility,
  feeds,
  feedStatuses,
  telegramCount,
  youtubeCount,
  amazonCount,
  unreadDropsCount,
  onRetryFeeds,
  renderRss,
  renderTelegram,
  renderYouTube,
  renderAmazon,
}: SourcesHubViewProps) {
  const health = summarizeFeedHealth(feeds, feedStatuses);

  const visibleTabs = TAB_ITEMS.filter(({ id }) => {
    if (id === activeTab) return true;
    if (id === 'telegram') return navVisibility?.telegram ?? true;
    if (id === 'youtube') return navVisibility?.youtube ?? true;
    if (id === 'amazon') return navVisibility?.amazon ?? true;
    return true;
  });

  const resolvedTab: SourcesHubTab = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : 'rss';

  const countFor = (id: SourcesHubTab) => {
    if (id === 'rss') return health.totalEnabled;
    if (id === 'telegram') return telegramCount;
    if (id === 'youtube') return youtubeCount;
    return amazonCount;
  };

  return (
    <div className="space-y-4 pb-2">
      <header className="pt-1 space-y-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <AppIcon
            width={46}
            height={46}
            className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl shadow-xs shrink-0 select-none"
          />
          <div className="min-w-0">
            <h1 className="font-editorial text-[32px] sm:text-[36px] font-bold leading-none tracking-tight text-pal-deep dark:text-white truncate">
              Seguiti
            </h1>
          </div>
        </div>

        {/* Segmented Hub Tabs */}
        <div className="grid gap-1.5 pb-0.5" style={{ gridTemplateColumns: "repeat(" + visibleTabs.length + ", minmax(0, 1fr))" }}>
          {visibleTabs.map(({ id, label }) => {
            const isActive = resolvedTab === id;
            const count = countFor(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeTab(id)}
                aria-pressed={isActive}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 rounded-xl text-xs font-semibold min-w-0 transition-colors ${
                  isActive
                    ? 'bg-[#E9DDFB] dark:bg-[#D2B2F8] text-[#28124D] dark:text-[#1A1026]'
                    : 'bg-white dark:bg-[#1F1926] border border-black/[0.08] dark:border-white/[0.1] text-pal-deep dark:text-[#ECE6F6] hover:border-pal-amethyst/45'
                }`}
              >
                <span>{label}</span>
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

        {/* Feed Health Summary on RSS tab */}
        {resolvedTab === 'rss' && health.totalEnabled > 0 && (
          <div
            className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-3 border ${
              health.failing.length > 0
                ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-200/80 dark:border-amber-500/25 text-amber-900 dark:text-amber-100'
                : 'bg-white dark:bg-[#1F1926] border-black/[0.06] dark:border-white/[0.06] text-pal-deep dark:text-[#ECE6F6]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {health.failing.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : health.healthy === health.totalEnabled ? (
                <CheckCircle2 className="w-4 h-4 text-[#22A853] dark:text-[#6AD985] shrink-0" />
              ) : (
                <Clock className="w-4 h-4 shrink-0" />
              )}
              <span className="text-[13px] font-medium truncate">
                {health.failing.length > 0
                  ? `${health.failing.length} ${health.failing.length === 1 ? 'feed non raggiungibile' : 'feed non raggiungibili'} su ${health.totalEnabled}`
                  : `${health.healthy} su ${health.totalEnabled} fonti attive verificate`}
              </span>
            </div>
            {health.failing.length > 0 && (
              <button
                type="button"
                onClick={onRetryFeeds}
                className="text-xs font-semibold hover:underline whitespace-nowrap shrink-0"
              >
                Riprova
              </button>
            )}
          </div>
        )}
      </header>

      <div>
        {resolvedTab === 'rss' && renderRss()}
        {resolvedTab === 'telegram' && renderTelegram()}
        {resolvedTab === 'youtube' && renderYouTube()}
        {resolvedTab === 'amazon' && renderAmazon()}
      </div>
    </div>
  );
}
