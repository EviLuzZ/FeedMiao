import { useEffect, useState } from 'react';
import {
  Bookmark,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Layers,
  MoreHorizontal,
  EyeOff,
  Play,
  RefreshCw,
  Rss,
  Search,
  Send,
  X,
} from 'lucide-react';
import { useImageLoadingPolicy } from '../lib/performancePrefs';
import { ArticleCover } from './ArticleCover';
import { WindowedGrid } from './WindowedGrid';
import type {UnifiedFeedModel,UnifiedPlatformFilter} from '../lib/unifiedFeed';
export type {UnifiedPlatformFilter} from '../lib/unifiedFeed';
import { useFeedDensity } from '../lib/settingsPrefs';
import type { NavVisibility } from '../lib/statusFormatting';
import {
  formatRelativeTimeIt,
  type Article,
  type FeedSource,
} from '../types/feed';
import { AppIcon } from './FeedMiaoLogo';
import { SectionErrorBanner } from './SectionState';
import type { MediaPlatform } from './TodayView';
import { SwipeArticleCard } from './SwipeArticleCard';

interface UnifiedFeedViewProps {
  model:UnifiedFeedModel;
  visibleCount:number;
  onLoadMore:()=>void;
  focusedIndex:number;
  navVisibility?: NavVisibility;
  availableCategories: readonly string[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  selectedSource: FeedSource | null;
  onClearSelectedSource: () => void;
  unreadOnly: boolean;
  onToggleUnreadOnly: () => void;
  groupDuplicates: boolean;
  onToggleGroupDuplicates: () => void;
  platformFilter: UnifiedPlatformFilter;
  onChangePlatformFilter: (filter: UnifiedPlatformFilter) => void;
  savedKeySet: Set<string>;
  readKeySet: Set<string>;
  loading: boolean;
  refreshing?: boolean;
  errorMessage?: string | null;
  onRefresh: () => void;
  onOpenSearch: () => void;
  onOpenArticle: (article: Article) => void;
  onImageResolved?:(key:string,url:string)=>void;
  onToggleSave: (article: Article) => void;
  onMarkAllRead: (keys: string[]) => void;
  onToggleRead: (article: Article) => void;
  onArticleActions: (article: Article) => void;
  hiddenCount: number;
  onRestoreHidden: () => void;
}

function PlatformBadgeIcon({
  platform,
  className = 'w-3.5 h-3.5',
}: {
  platform: MediaPlatform;
  className?: string;
}) {
  if (platform === 'telegram') {
    return <Send className={`${className} text-[#33A6E8] shrink-0`} aria-hidden="true" />;
  }
  if (platform === 'youtube') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex items-center justify-center w-[18px] h-[13px] rounded-[4px] bg-[#E53935] text-white shrink-0"
      >
        <Play className="w-2.5 h-2.5 fill-current ml-[0.5px]" />
      </span>
    );
  }
  return <Rss className={`${className} text-[#F28C28] shrink-0`} aria-hidden="true" />;
}

export function UnifiedFeedView({
  model, visibleCount, onLoadMore, focusedIndex,
  navVisibility,
  availableCategories,
  selectedCategory,
  onSelectCategory,
  selectedSource,
  onClearSelectedSource,
  unreadOnly,
  onToggleUnreadOnly,
  groupDuplicates,
  onToggleGroupDuplicates,
  platformFilter,
  onChangePlatformFilter,
  savedKeySet,
  readKeySet,
  loading,
  refreshing,
  errorMessage,
  onRefresh,
  onOpenSearch,
  onOpenArticle, onImageResolved,
  onToggleSave,
  onMarkAllRead, onToggleRead, onArticleActions, hiddenCount, onRestoreHidden,
}: UnifiedFeedViewProps) {
  const [expandedClusterKey, setExpandedClusterKey] = useState<string | null>(null);
  const feedDensity = useFeedDensity();
  const {autoLoad} = useImageLoadingPolicy();
  const isRefreshing = refreshing ?? loading;
  const showTelegram = navVisibility?.telegram ?? true;
  const showYouTube = navVisibility?.youtube ?? true;
  const effectivePlatformFilter: UnifiedPlatformFilter =
    (platformFilter === 'telegram' && !showTelegram) ||
    (platformFilter === 'youtube' && !showYouTube)
      ? 'all'
      : platformFilter;

  const {clusters,unreadKeys:unreadVisibleKeys}=model;
  const visibleClusters=clusters.slice(0,visibleCount);
  useEffect(()=>{
    if(focusedIndex<0)return;
    const frame=requestAnimationFrame(()=>document.querySelector('[data-feed-index="'+focusedIndex+'"]')?.scrollIntoView({block:'nearest'}));
    return()=>cancelAnimationFrame(frame);
  },[focusedIndex,visibleCount]);
  const filterButtons: ReadonlyArray<{
    id: UnifiedPlatformFilter;
    label: string;
  }> = [
    { id: 'all', label: 'Tutti' },
    { id: 'rss', label: 'RSS' },
    ...(showTelegram ? [{ id: 'telegram' as const, label: 'Telegram' }] : []),
    ...(showYouTube ? [{ id: 'youtube' as const, label: 'YouTube' }] : []),
  ];

  return (
    <div className="space-y-4 pb-2">
      {/* Header matching mockup */}
      <header className="flex items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3 min-w-0">
          <AppIcon
            width={44}
            height={44}
            className="h-10 w-10 sm:h-11 sm:w-11 rounded-2xl shadow-xs shrink-0 select-none"
          />
          <h1 className="font-editorial text-[34px] sm:text-[38px] font-bold leading-none tracking-tight text-pal-deep dark:text-white truncate">
            Feed
          </h1>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Aggiorna feed"
            title="Aggiorna feed"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-2xl text-pal-muted dark:text-[#CFC8DA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] disabled:opacity-45 transition-colors"
          >
            <RefreshCw className={`w-[19px] h-[19px] ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Cerca in FeedMiao"
            title="Ricerca universale"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-2xl text-pal-deep dark:text-[#ECE6F6] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
          >
            <Search className="w-[21px] h-[21px]" strokeWidth={1.9} />
          </button>
        </div>
      </header>

      {/* Platform Filter Tabs matching mockup */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {filterButtons.map(({ id, label }) => {
          const isActive = effectivePlatformFilter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onChangePlatformFilter(id);
              }}
              aria-pressed={isActive}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-2xl text-[13.5px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-[#E9DDFB] dark:bg-[#D2B2F8] text-[#28124D] dark:text-[#1A1026]'
                  : 'bg-white dark:bg-[#1F1926] border border-black/[0.08] dark:border-white/[0.1] text-pal-deep dark:text-[#ECE6F6] hover:border-pal-amethyst/45'
              }`}
            >
              {id !== 'all' && <PlatformBadgeIcon platform={id} className="w-3.5 h-3.5" />}
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {errorMessage && (
        <SectionErrorBanner message={errorMessage} onRetry={onRefresh} />
      )}

      {/* Selected source filter notice */}
      {selectedSource && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[#E9DDFB]/70 dark:bg-[#D2B2F8]/15 text-[13px] font-medium text-[#28124D] dark:text-[#E5D3FB]">
          <span className="truncate">Fonte: {selectedSource.name}</span>
          <button
            type="button"
            onClick={onClearSelectedSource}
            className="inline-flex items-center gap-1 text-xs font-semibold hover:underline whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Mostra tutte</span>
          </button>
        </div>
      )}

      {/* Subtle secondary controls (categories, unread, group duplicates) */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-[12px]">
        <button
          type="button"
          onClick={onToggleUnreadOnly}
          aria-pressed={unreadOnly}
          className={`px-3 min-h-[34px] rounded-xl font-medium whitespace-nowrap shrink-0 transition-colors ${
            unreadOnly
              ? 'bg-pal-royal/15 dark:bg-[#D2B2F8]/20 text-pal-royal dark:text-[#D2B2F8]'
              : 'text-pal-muted dark:text-[#B9B0C7] hover:text-pal-deep dark:hover:text-white'
          }`}
        >
          Solo non lette
        </button>
        <button
          type="button"
          onClick={onToggleGroupDuplicates}
          aria-pressed={groupDuplicates}
          className={`inline-flex items-center gap-1 px-3 min-h-[34px] rounded-xl font-medium whitespace-nowrap shrink-0 transition-colors ${
            groupDuplicates
              ? 'bg-pal-royal/15 dark:bg-[#D2B2F8]/20 text-pal-royal dark:text-[#D2B2F8]'
              : 'text-pal-muted dark:text-[#B9B0C7] hover:text-pal-deep dark:hover:text-white'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Raggruppa simili</span>
        </button>
        {unreadVisibleKeys.length > 0 && (
          <button
            type="button"
            onClick={() => onMarkAllRead(unreadVisibleKeys)}
            className="inline-flex items-center gap-1 px-3 min-h-[34px] rounded-xl font-medium text-pal-muted dark:text-[#B9B0C7] hover:text-pal-deep dark:hover:text-white whitespace-nowrap shrink-0"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Segna lette</span>
          </button>
        )}
        {platformFilter !== 'telegram' &&
          platformFilter !== 'youtube' &&
          availableCategories.length > 0 && (
            <>
              <span aria-hidden="true" className="h-4 w-px bg-black/10 dark:bg-white/10 shrink-0" />
              {['Tutti', ...availableCategories].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelectCategory(cat)}
                  className={`px-2.5 min-h-[34px] rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                    selectedCategory === cat
                      ? 'font-semibold text-pal-royal dark:text-[#D2B2F8]'
                      : 'text-pal-muted dark:text-[#A89FBB] hover:text-pal-deep dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </>
          )}
      </div>

      {hiddenCount > 0 && <button type="button" onClick={onRestoreHidden} className="flex items-center gap-1.5 min-h-[34px] text-xs text-pal-muted dark:text-pal-lilac hover:text-pal-royal dark:hover:text-white"><EyeOff className="w-3.5 h-3.5"/> Ripristina articoli nascosti ({hiddenCount})</button>}

      {/* Feed Cards matching mockup */}
      {visibleClusters.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#1F1926] border border-black/[0.06] dark:border-white/[0.06] p-8 text-center">
          <p className="font-editorial text-lg font-semibold text-pal-deep dark:text-white">
            Nessun contenuto da mostrare
          </p>
          <p className="mt-1.5 text-sm text-pal-muted dark:text-[#B9B0C7]">
            {unreadOnly
              ? 'Hai letto tutto in questa vista. Disattiva «Solo non lette» per rivedere gli articoli recenti.'
              : 'Aggiungi una fonte RSS, un canale Telegram o YouTube dalla scheda Fonti.'}
          </p>
        </div>
      ) : (
        <WindowedGrid items={visibleClusters} itemKey={item=>item.primary.articleKey}
          gridClassName={`grid grid-cols-1 lg:grid-cols-2 ${feedDensity==='compact'?'gap-2.5':'gap-3.5'}`}
          gapClassName={feedDensity==='compact'?'gap-2.5':'gap-3.5'}
          estimatedRowHeight={feedDensity==='large'?330:feedDensity==='compact'?110:145} focusIndex={focusedIndex}
          renderItem={({primary,platform,related},index)=>{
            const isSaved = savedKeySet.has(primary.articleKey);
            const isRead = readKeySet.has(primary.articleKey);
            const isExpanded = expandedClusterKey === primary.articleKey;
            const isLarge = feedDensity === 'large';
            const isCompact = feedDensity === 'compact';

            return (
              <SwipeArticleCard key={primary.articleKey} read={isRead} saved={isSaved} onToggleRead={() => onToggleRead(primary)} onToggleSave={() => onToggleSave(primary)} onLongPress={() => onArticleActions(primary)}>
              <article data-feed-index={index}
                className={`${
                  isCompact ? 'rounded-2xl p-2.5 sm:p-3' : 'rounded-3xl p-3.5 sm:p-4'
                } bg-white dark:bg-[#1F1926] border border-black/[0.06] dark:border-white/[0.06] transition-colors hover:border-pal-amethyst/35 ${
                  (isRead ? 'opacity-78 ' : '')+(focusedIndex===index?' ring-2 ring-pal-amethyst':'')
                }`}
              >
                <div className={isLarge ? 'flex flex-col gap-3' : 'flex items-start gap-3'}>
                  <ArticleCover key={primary.link} src={primary.imageUrl} link={primary.link} title={primary.title}
                    autoLoad={autoLoad} allowDiscovery={platform==='rss'} onOpen={()=>onOpenArticle(primary)} onResolved={url=>onImageResolved?.(primary.articleKey,url)}
                    className={`shrink-0 overflow-hidden ${isLarge?'w-full h-[184px] sm:h-[204px] rounded-2xl':isCompact?'w-[78px] sm:w-[92px] h-[58px] sm:h-[66px] rounded-xl':'w-[126px] sm:w-[164px] h-[88px] sm:h-[108px] rounded-2xl'}`}
                    fallback={<PlatformBadgeIcon platform={platform} className="w-6 h-6"/>}
                    overlay={platform==='youtube'?<span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-black/20"><Play className="w-5 h-5 fill-current text-white"/></span>:undefined}/>
                  <div className="min-w-0 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 text-[12px] text-pal-muted dark:text-[#C4BBD0]">
                        <PlatformBadgeIcon platform={platform} />
                        <span className="truncate font-medium">{primary.sourceName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap shrink-0">
                          {formatRelativeTimeIt(primary.publishedAt)}
                        </span>
                      </div>
                      <div className="flex items-center shrink-0">
                      <button
                        data-no-article-gesture
                        type="button"
                        onClick={() => onToggleSave(primary)}
                        aria-label={isSaved ? 'Rimuovi dai salvati' : 'Salva articolo'}
                        className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] -my-1.5 -mr-1.5 rounded-xl transition-colors shrink-0 ${
                          isSaved
                            ? 'text-pal-royal dark:text-[#D2B2F8]'
                            : 'text-pal-muted/75 dark:text-[#A89FBB] hover:text-pal-deep dark:hover:text-white'
                        }`}
                      >
                        <Bookmark className={`w-[18px] h-[18px] ${isSaved ? 'fill-current' : ''}`} />
                      </button>
                      <button data-no-article-gesture type="button" aria-label="Altre azioni articolo" onClick={() => onArticleActions(primary)} className="min-w-[34px] min-h-[34px] -my-1.5 -mr-1 rounded-xl flex items-center justify-center text-pal-muted dark:text-pal-lilac"><MoreHorizontal className="w-[18px] h-[18px]"/></button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenArticle(primary)}
                      className="mt-1.5 text-left group focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst rounded-lg"
                    >
                      <h2
                        className={`${
                          isCompact
                            ? 'text-[14.5px] sm:text-[15px] line-clamp-2'
                            : isLarge
                              ? 'text-[17.5px] sm:text-[18.5px] line-clamp-3'
                              : 'text-[16px] sm:text-[17px] line-clamp-3'
                        } font-semibold leading-snug text-pal-deep dark:text-white group-hover:text-pal-royal dark:group-hover:text-[#D2B2F8] transition-colors`}
                      >
                        {primary.title}
                      </h2>
                      {isLarge && primary.excerpt && (
                        <p className="mt-1.5 text-[13px] leading-relaxed text-pal-muted dark:text-[#BDB4CA] line-clamp-2">
                          {primary.excerpt}
                        </p>
                      )}
                    </button>
                  </div>
                </div>

                {/* Expandable multi-source comparison */}
                {related.length > 0 && (
                  <div data-no-article-gesture className="mt-3 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedClusterKey(isExpanded ? null : primary.articleKey)
                      }
                      className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-pal-royal dark:text-[#D2B2F8] hover:underline"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>
                        Confronta con {related.length}{' '}
                        {related.length === 1 ? 'altra fonte' : 'altre fonti'}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {isExpanded && (
                      <div className="mt-2 space-y-1.5">
                        {related.map((rel) => (
                          <button
                            key={rel.articleKey}
                            type="button"
                            onClick={() => onOpenArticle(rel)}
                            className="w-full text-left px-3 py-2 rounded-xl bg-black/[0.025] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                          >
                            <p className="text-[13px] font-medium text-pal-deep dark:text-[#ECE6F6] line-clamp-1">
                              {rel.title}
                            </p>
                            <p className="text-[11px] text-pal-muted dark:text-[#B9B0C7]">
                              {rel.sourceName} · {formatRelativeTimeIt(rel.publishedAt)}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
              </SwipeArticleCard>
            );
          }} />
      )}

      {visibleCount < clusters.length && (
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={onLoadMore}
            className="min-h-[44px] px-6 rounded-2xl bg-white dark:bg-[#1F1926] border border-black/[0.08] dark:border-white/[0.1] text-sm font-semibold text-pal-deep dark:text-[#ECE6F6] hover:border-pal-amethyst/45 transition-colors"
          >
            Mostra altri ({clusters.length - visibleCount})
          </button>
        </div>
      )}
    </div>
  );
}
