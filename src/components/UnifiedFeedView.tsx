import { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  MoreHorizontal,
  ImageOff,
  Folder,
  SlidersHorizontal,
  Play,
  RefreshCw,
  Rss,
  Search,
  Send,
  X,
} from 'lucide-react';
import { useImageLoadingPolicy } from '../lib/performancePrefs';
import { ArticleCover } from './ArticleCover';
import { SourceFavicon } from './ArticleImage';
import { WindowedGrid } from './WindowedGrid';
import { FeedAdDemo } from './FeedAdDemo';
import {buildFeedRows,feedRowFocusIndex,type FeedAdInterval} from '../lib/feedAdSlots';
import type {UnifiedFeedModel,UnifiedPlatformFilter} from '../lib/unifiedFeed';
export type {UnifiedPlatformFilter} from '../lib/unifiedFeed';
import { useFeedDensity } from '../lib/settingsPrefs';
import {FeedFilterSheet,FEED_ORDER_LABELS} from './FeedFilterSheet';
import type {FeedOrder} from '../lib/feedViewPrefs';
import {
  formatRelativeTimeIt,
  type Article,
  type FeedSource,
} from '../types/feed';
import { MainSectionHeader } from './MainSectionHeader';
import { SectionErrorBanner } from './SectionState';
import type { MediaPlatform } from './TodayView';
import { SwipeArticleCard } from './SwipeArticleCard';

interface UnifiedFeedViewProps {
  model:UnifiedFeedModel;
  visibleCount:number;
  onLoadMore:()=>void;
  focusedIndex:number;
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
  order:FeedOrder;
  onChangeOrder:(order:FeedOrder)=>void;
  savedKeySet: Set<string>;
  readKeySet: Set<string>;
  loading: boolean;
  refreshing?: boolean;
  errorMessage?: string | null;
  onRefresh: () => void;
  onOpenSearch: () => void;
  onOpenSaved?:()=>void;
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
  order,onChangeOrder,
  savedKeySet,
  readKeySet,
  loading,
  refreshing,
  errorMessage,
  onRefresh,
  onOpenSearch,
  onOpenSaved,
  onOpenArticle, onImageResolved,
  onToggleSave,
  onMarkAllRead, onToggleRead, onArticleActions, hiddenCount, onRestoreHidden,
}: UnifiedFeedViewProps) {
  const [expandedClusterKey, setExpandedClusterKey] = useState<string | null>(null);
  const [filtersOpen,setFiltersOpen]=useState(false);
  const adsDemo=import.meta.env.VITE_FEED_ADS_DEMO==='true';
  const [adInterval,setAdInterval]=useState<FeedAdInterval>(()=>{try{const n=Number(localStorage.getItem('feedmiao-lab-ad-interval')??0);return n===8||n===10||n===12?n:0;}catch{return 0;}});
  useEffect(()=>{try{localStorage.setItem('feedmiao-lab-ad-interval',String(adInterval));}catch{}},[adInterval]);
  const feedDensity = useFeedDensity();
  const {autoLoad} = useImageLoadingPolicy();
  const isRefreshing = refreshing ?? loading;

  const {clusters,unreadKeys:unreadVisibleKeys}=model;
  const visibleClusters=clusters.slice(0,visibleCount);
  const feedRows=buildFeedRows(visibleClusters,adsDemo?adInterval:0);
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
    { id: 'telegram', label: 'Telegram' },
    { id: 'youtube', label: 'YouTube' },
  ];

  return (
    <div className="space-y-2 pb-2">
      <MainSectionHeader title="Feed" actions={<>
          {import.meta.env.VITE_FEEDMIAO_PREMIUM_BETA==='true'&&onOpenSaved&&<button type="button" aria-label="Salvati" title="Salvati" onClick={onOpenSaved} className="min-w-11 min-h-11 grid place-items-center text-pal-royal dark:text-pal-lilac"><Bookmark size={21}/></button>}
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
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-2xl text-pal-deep dark:text-pal-mist hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
          >
            <Search className="w-[21px] h-[21px]" strokeWidth={1.9} />
          </button>
      </>} />

      {/* Platform Filter Tabs matching mockup */}
      <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/50 dark:border-white/10">
        {filterButtons.map(({ id, label }) => {
          const isActive = platformFilter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onChangePlatformFilter(id);
              }}
              aria-pressed={isActive}
              className={`flex items-center justify-center flex-wrap gap-1 min-h-[40px] px-0.5 rounded-lg text-[12px] sm:text-[13px] font-semibold min-w-0 transition-colors ${
                isActive
                  ? 'fm-nav-selected bg-pal-lilac text-pal-deep dark:bg-pal-amethyst dark:text-pal-dark-bg'
                  : 'text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30'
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

      <div className="flex flex-wrap items-center gap-1">
        {platformFilter !== 'telegram' && platformFilter !== 'youtube' && <label className="flex flex-1 min-w-[100px] max-w-full items-center gap-1.5 px-2.5 rounded-xl min-h-[44px] bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/10">
          <Folder className="w-4 h-4 shrink-0 text-pal-royal dark:text-pal-amethyst" aria-hidden="true"/>
          <select aria-label="Categorie RSS" value={selectedCategory} onChange={e=>onSelectCategory(e.target.value)} className="w-full min-w-0 min-h-[44px] text-sm bg-transparent text-pal-deep dark:text-pal-mist">
            {['Tutti',...availableCategories.filter(c=>c!=='Tutti')].map(cat=><option key={cat} value={cat}>{cat==='Tutti'?'Tutte le categorie':cat}</option>)}
          </select>
        </label>}
        <button type="button" onClick={onToggleUnreadOnly} aria-pressed={unreadOnly} className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold whitespace-nowrap border ${unreadOnly?'bg-pal-lilac text-pal-deep border-transparent dark:bg-pal-amethyst dark:text-pal-dark-bg':'bg-white dark:bg-pal-dark-card border-pal-lilac/60 dark:border-white/10'}`}>Non letti</button>
        <button type="button" onClick={()=>setFiltersOpen(true)} aria-label="Filtri e visualizzazione" aria-expanded={filtersOpen} className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/10 text-pal-royal dark:text-pal-amethyst"><SlidersHorizontal className="w-5 h-5"/></button>
        <span className="ml-auto text-xs text-pal-muted dark:text-pal-lilac whitespace-nowrap" aria-label={`${clusters.length} notizie`}>{clusters.length}</span>
        <button type="button" onClick={()=>setFiltersOpen(true)} className="min-h-[44px] flex items-center gap-1 text-xs whitespace-nowrap font-semibold text-pal-royal dark:text-pal-amethyst">{FEED_ORDER_LABELS[order]} <ChevronDown className="w-4 h-4"/></button>
      </div>
      {filtersOpen&&<FeedFilterSheet order={order} onChangeOrder={onChangeOrder} density={feedDensity} groupDuplicates={groupDuplicates} onToggleGroupDuplicates={onToggleGroupDuplicates} unreadCount={unreadVisibleKeys.length} onMarkAllRead={()=>onMarkAllRead(unreadVisibleKeys)} hiddenCount={hiddenCount} onRestoreHidden={onRestoreHidden} onClose={()=>setFiltersOpen(false)}/>}
      {adsDemo&&<label className="flex items-center justify-between gap-2 text-xs text-pal-muted dark:text-pal-lilac px-1" data-no-pull-refresh><span>MiaoLab · Annunci demo</span><select aria-label="Frequenza annunci di prova" className="min-h-11 rounded-xl border border-pal-lilac/60 dark:border-white/10 px-2 bg-white dark:bg-pal-dark-card text-pal-royal dark:text-pal-amethyst" value={adInterval} onChange={e=>{const value=Number(e.target.value);if(value===0||value===8||value===10||value===12)setAdInterval(value);}}><option value={0}>Nessuno</option><option value={8}>Ogni 8</option><option value={10}>Ogni 10</option><option value={12}>Ogni 12</option></select></label>}
      {/* Feed Cards matching mockup */}
      {visibleClusters.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-pal-dark-card border border-black/[0.06] dark:border-white/[0.06] p-8 text-center">
          <p className="font-editorial text-lg font-semibold text-pal-deep dark:text-white">
            Nessun contenuto da mostrare
          </p>
          <p className="mt-1.5 text-sm text-pal-muted dark:text-[#B9B0C7]">
            {unreadOnly
              ? 'Hai letto tutto in questa vista. Disattiva «Solo non lette» per rivedere gli articoli recenti.'
              : 'Aggiungi una fonte RSS, un canale Telegram o YouTube dalla scheda Seguiti.'}
          </p>
        </div>
      ) : (
        <WindowedGrid items={feedRows} itemKey={row=>row.kind==='ad'?'demo-ad-'+row.afterArticle:row.item.primary.articleKey}
          gridClassName={`grid grid-cols-1 lg:grid-cols-2 ${feedDensity==='compact'?'gap-2.5':'gap-2.5'}`}
          gapClassName={feedDensity==='compact'?'gap-2.5':'gap-2.5'}
          estimatedRowHeight={feedDensity==='large'?350:feedDensity==='compact'?108:138} focusIndex={feedRowFocusIndex(feedRows,focusedIndex)}
          renderItem={(row)=>{
            if(row.kind==='ad')return <FeedAdDemo key={'demo-ad-'+row.afterArticle} slot={row.afterArticle}/>;
            const {primary,platform,related}=row.item;
            const index=row.articleIndex;
            const isSaved = savedKeySet.has(primary.articleKey);
            const isRead = readKeySet.has(primary.articleKey);
            const isExpanded = expandedClusterKey === primary.articleKey;
            const isLarge = feedDensity === 'large';
            const isCompact = feedDensity === 'compact';

            return (
              <SwipeArticleCard key={primary.articleKey} read={isRead} saved={isSaved} onToggleRead={() => onToggleRead(primary)} onToggleSave={() => onToggleSave(primary)} onLongPress={() => onArticleActions(primary)}>
              <article data-feed-index={index}
                className={`${
                  isCompact ? 'rounded-2xl p-2 sm:p-2.5' : isLarge ? 'rounded-3xl p-3 sm:p-3.5' : 'rounded-2xl p-2.5 sm:p-3'
                } bg-white dark:bg-pal-dark-card border border-black/[0.06] dark:border-white/[0.06] transition-colors hover:border-pal-amethyst/35 ${
                  (isRead ? 'opacity-78 ' : '')+(focusedIndex===index?' ring-2 ring-pal-amethyst':'')
                }`}
              >
                <div className="flex items-center gap-1 min-w-0 mb-0.5">
                  <span className="w-7 h-7 rounded-lg shrink-0 bg-pal-lilac/40 dark:bg-pal-dark-bg flex items-center justify-center">
                    {platform==='rss' ? <SourceFavicon src={primary.faviconUrl} name={primary.sourceName} size="md"/> : <PlatformBadgeIcon platform={platform} className="w-4 h-4"/>}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold truncate" title={primary.sourceName}>{primary.sourceName}</p>
                    <div className="flex gap-1 items-center text-[10px] leading-tight text-pal-muted dark:text-pal-lilac min-w-0">
                      {!isRead&&<span className="w-1.5 h-1.5 rounded-full bg-pal-amethyst shrink-0" aria-label="Non letto"/>}
                      {primary.category&&<><span className="truncate min-w-0" title={primary.category}>{primary.category}</span><span className="shrink-0" aria-hidden="true">·</span></>}
                      <span className="shrink-0 whitespace-nowrap">{formatRelativeTimeIt(primary.publishedAt)}</span>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0 -mr-1" data-no-article-gesture>
                    <button type="button" aria-label={isRead?'Segna come non letto':'Segna come letto'} aria-pressed={isRead} onClick={()=>onToggleRead(primary)} className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center ${isRead?'bg-pal-lilac/40 text-pal-royal dark:text-pal-amethyst':'text-pal-muted dark:text-pal-lilac'}`}><Check className="w-4 h-4"/></button>
                    <button type="button" aria-label={isSaved?'Rimuovi dai salvati':'Salva articolo'} aria-pressed={isSaved} onClick={()=>onToggleSave(primary)} className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center ${isSaved?'text-pal-royal dark:text-pal-amethyst':'text-pal-muted dark:text-pal-lilac'}`}><Bookmark className={`w-[18px] h-[18px] ${isSaved?'fill-current':''}`}/></button>
                    <button type="button" aria-label="Altre azioni articolo" onClick={()=>onArticleActions(primary)} className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-pal-muted dark:text-pal-lilac"><MoreHorizontal className="w-[18px] h-[18px]"/></button>
                  </div>
                </div>
                <div className={isLarge?'flex flex-col gap-2':'flex items-center gap-2.5'}>
                  <button type="button" onClick={()=>onOpenArticle(primary)} className="min-w-0 flex-1 text-left group focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst rounded-lg">
                    <h2 className={`${isCompact?'text-[14px] line-clamp-2':isLarge?'text-[18px] line-clamp-3':'text-[15px] line-clamp-3'} font-semibold leading-snug break-words text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-amethyst`}>{primary.title}</h2>
                    {isLarge&&primary.excerpt&&<p className="mt-1 text-sm leading-relaxed text-pal-muted dark:text-pal-lilac line-clamp-2">{primary.excerpt}</p>}
                  </button>
                  <ArticleCover key={primary.link} src={primary.imageUrl} link={primary.link} title={primary.title}
                    autoLoad={autoLoad} allowDiscovery={platform==='rss'} onOpen={()=>onOpenArticle(primary)} onResolved={url=>onImageResolved?.(primary.articleKey,url)}
                    className={`shrink-0 overflow-hidden ${isLarge?'order-first w-full h-[184px] sm:h-[204px] rounded-2xl':isCompact?'w-[58px] h-[48px] rounded-lg':'w-[76px] sm:w-[96px] h-[60px] sm:h-[76px] rounded-xl'}`}
                    fallback={platform==='rss'?<ImageOff aria-hidden="true" className="w-6 h-6 text-pal-muted dark:text-pal-lilac"/>:<PlatformBadgeIcon platform={platform} className="w-6 h-6"/>}
                    overlay={platform==='youtube'?<span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-black/20"><Play className="w-5 h-5 fill-current text-white"/></span>:undefined}/>
                </div>


                {/* Expandable multi-source comparison */}
                {related.length > 0 && (
                  <div data-no-article-gesture className="mt-3 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedClusterKey(isExpanded ? null : primary.articleKey)
                      }
                      className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-pal-royal dark:text-pal-amethyst hover:underline"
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
                            <p className="text-[13px] font-medium text-pal-deep dark:text-pal-mist line-clamp-1">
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
            className="min-h-[44px] px-6 rounded-2xl bg-white dark:bg-pal-dark-card border border-black/[0.08] dark:border-white/[0.1] text-sm font-semibold text-pal-deep dark:text-pal-mist hover:border-pal-amethyst/45 transition-colors"
          >
            Mostra altri ({clusters.length - visibleCount})
          </button>
        </div>
      )}
    </div>
  );
}
