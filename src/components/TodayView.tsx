import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  ChevronRight,
  ImageDown,
  MoreHorizontal,
  Newspaper,
  Play,
  Rss,
  Search,
  Send,
  Settings,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import { formatAmazonPrice, type AmazonProduct } from '../lib/amazon';
import { useImageLoadingPolicy } from '../lib/performancePrefs';
import {
  DASHBOARD_SECTION_META,
  formatItalianDateHeader,
  moveDashboardSection,
  selectAmazonPriceDrops,
  summarizeFeedHealth,
  type DashboardPreferences,
  type DashboardSectionId,
} from '../lib/dashboardPrefs';
import type { TelegramChannel } from '../lib/telegram';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
  type FeedFetchStatus,
  type FeedSource,
} from '../types/feed';
import { SwipeArticleCard } from './SwipeArticleCard';
import { summarizeTodayReading } from '../lib/readingStatsPresentation';
import type { ReadingSession } from '../hooks/useReadingStats';
import type { DigestSnapshot } from '../lib/digestNotification';

export type MediaPlatform = 'rss' | 'telegram' | 'youtube';

interface TodayViewProps {
  articles: readonly Article[];
  telegramPosts: readonly Article[];
  telegramChannels: readonly TelegramChannel[];
  youtubeVideos: readonly Article[];
  feeds: readonly FeedSource[];
  feedStatuses: Record<string, FeedFetchStatus>;
  amazonProducts: readonly AmazonProduct[];
  savedArticles: readonly Article[];
  savedKeySet: Set<string>;
  readKeySet: Set<string>;
  highlightTags: readonly string[];
  sessions: readonly ReadingSession[];
  trackingEnabled: boolean;
  latestDigest: DigestSnapshot | null;
  onOpenDigest: (digest: DigestSnapshot) => void;
  onToggleRead: (article: Article) => void;
  onArticleActions: (article: Article) => void;
  dashboardPrefs: DashboardPreferences;
  onUpdateDashboardPrefs: (next: DashboardPreferences) => void;
  onOpenSearch: () => void;
  onOpenReadingStats: () => void;
  onOpenSettings: () => void;
  onOpenFeed: (platform?: 'all' | MediaPlatform) => void;
  onOpenUnread: () => void;
  onOpenSources: (tab?: 'rss' | 'telegram' | 'youtube' | 'amazon') => void;
  onOpenSaved: () => void;
  onOpenArticle: (article: Article) => void;
  onToggleSave: (article: Article) => void;
  onOpenAmazonProduct: (productId: string) => void;
  onSelectSourceShortcut: (feedId: string) => void;
  onRetryFeeds: () => void;
}

function PlatformIcon({ platform, className = 'w-3.5 h-3.5' }: { platform: MediaPlatform; className?: string }) {
  if (platform === 'telegram') {
    return <Send className={`${className} text-[#33A6E8] shrink-0`} aria-hidden="true" />;
  }
  if (platform === 'youtube') {
    return (
      <span
        aria-hidden="true"
        className="inline-flex items-center justify-center w-4 h-3 rounded-[4px] bg-[#E53935] text-white shrink-0"
      >
        <Play className="w-2 h-2 fill-current ml-[0.5px]" />
      </span>
    );
  }
  return <Rss className={`${className} text-[#F28C28] shrink-0`} aria-hidden="true" />;
}

function SafeThumb({
  src,
  alt,
  platform,
  aspectClass = 'w-[106px] sm:w-[124px] h-[72px] sm:h-[82px]',
}: {
  src?: string;
  alt: string;
  platform: MediaPlatform;
  aspectClass?: string;
}) {
  const { autoLoad } = useImageLoadingPolicy();
  const [broken, setBroken] = useState(false);
  const [manualLoad, setManualLoad] = useState(false);
  const safeSrc = src && isSafeHttpUrl(src) && !broken ? src : '';

  if (!safeSrc) {
    return (
      <div
        className={`${aspectClass} rounded-2xl shrink-0 flex items-center justify-center bg-gradient-to-br from-[#EDE6F8] to-[#DDD2F2] dark:from-[#2C2338] dark:to-[#1E1728]`}
      >
        <PlatformIcon platform={platform} className="w-6 h-6" />
      </div>
    );
  }

  if (!autoLoad && !manualLoad) {
    return (
      <span
        role="button"
        tabIndex={0}
        aria-label={`Carica immagine per ${alt}`}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setManualLoad(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
            e.preventDefault();
            setManualLoad(true);
          }
        }}
        className={`${aspectClass} rounded-2xl shrink-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#EDE6F8] to-[#DDD2F2] dark:from-[#2C2338] dark:to-[#1E1728] text-pal-royal dark:text-[#D2B2F8] cursor-pointer select-none px-2 text-center`}
      >
        <ImageDown className="w-4 h-4" aria-hidden="true" />
        <span className="text-[10.5px] font-semibold leading-tight">Carica</span>
      </span>
    );
  }

  return (
    <div className={`${aspectClass} rounded-2xl overflow-hidden shrink-0 relative bg-black/[0.04] dark:bg-white/[0.05]`}>
      <img
        src={safeSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="w-full h-full object-cover"
      />
      {platform === 'youtube' && (
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center bg-black/20"
        >
          <span className="w-8 h-8 rounded-full bg-black/65 text-white flex items-center justify-center">
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          </span>
        </span>
      )}
    </div>
  );
}

function ProductThumb({ src, alt }: { src?: string; alt: string }) {
  const { autoLoad } = useImageLoadingPolicy();
  const [broken, setBroken] = useState(false);
  const [manualLoad, setManualLoad] = useState(false);
  const safeSrc = src && isSafeHttpUrl(src) && !broken ? src : '';

  if (safeSrc && !autoLoad && !manualLoad) {
    return (
      <span
        role="button"
        tabIndex={0}
        aria-label={`Carica immagine prodotto: ${alt}`}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setManualLoad(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
            e.preventDefault();
            setManualLoad(true);
          }
        }}
        className="w-[96px] sm:w-[110px] h-[76px] sm:h-[86px] rounded-2xl shrink-0 bg-gradient-to-br from-[#EDE6F8] to-[#DDD2F2] dark:from-[#2C2338] dark:to-[#1E1728] text-pal-royal dark:text-[#D2B2F8] flex flex-col items-center justify-center gap-1 cursor-pointer select-none"
      >
        <ImageDown className="w-4 h-4" aria-hidden="true" />
        <span className="text-[10.5px] font-semibold">Carica</span>
      </span>
    );
  }

  return (
    <div className="w-[96px] sm:w-[110px] h-[76px] sm:h-[86px] rounded-2xl overflow-hidden shrink-0 bg-white dark:bg-[#EFECEF] flex items-center justify-center p-1.5">
      {safeSrc ? (
        <img
          src={safeSrc}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="w-full h-full object-contain"
        />
      ) : (
        <Tag className="w-7 h-7 text-[#5C556B]" aria-hidden="true" />
      )}
    </div>
  );
}

export function TodayView({
  articles,
  telegramPosts,
  telegramChannels,
  youtubeVideos,
  feeds,
  feedStatuses,
  amazonProducts,
  savedArticles,
  savedKeySet,
  readKeySet,
  highlightTags,
  sessions, trackingEnabled, latestDigest, onOpenDigest, onToggleRead, onArticleActions,
  dashboardPrefs,
  onUpdateDashboardPrefs,
  onOpenSearch,
  onOpenReadingStats,
  onOpenSettings,
  onOpenFeed,
  onOpenUnread,
  onOpenSources,
  onOpenSaved,
  onOpenArticle,
  onToggleSave,
  onOpenAmazonProduct,
  onSelectSourceShortcut,
  onRetryFeeds,
}: TodayViewProps) {
  const [customizing, setCustomizing] = useState(false);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  const dateLabel = formatItalianDateHeader(now);
  const todayReading = useMemo(() => summarizeTodayReading(sessions, now), [sessions, now]);
  const enabledRssFeeds = useMemo(() => feeds.filter((f) => f.enabled), [feeds]);

  const health = useMemo(
    () => summarizeFeedHealth(feeds, feedStatuses),
    [feeds, feedStatuses]
  );

  const priceDrops = useMemo(
    () => selectAmazonPriceDrops(amazonProducts),
    [amazonProducts]
  );

  const unifiedUnread = useMemo(() => {
    type Tagged = { article: Article; platform: MediaPlatform; keywordBoost: boolean; ts: number };
    const normTags = highlightTags
      .map((t) => t.toLowerCase().trim())
      .filter((t) => t.length >= 2);
    const items: Tagged[] = [];
    const seen = new Set<string>();

    const push = (art: Article, platform: MediaPlatform) => {
      if (readKeySet.has(art.articleKey)) return;
      const dedupeKey = art.link || art.articleKey;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      const hay = `${art.title} ${art.excerpt} ${art.sourceName}`.toLowerCase();
      const keywordBoost = normTags.some((kw) => hay.includes(kw));
      const ts = Date.parse(art.publishedAt) || 0;
      items.push({ article: art, platform, keywordBoost, ts });
    };

    for (const a of articles) push(a, 'rss');
    for (const t of telegramPosts) push(t, 'telegram');
    for (const y of youtubeVideos) push(y, 'youtube');

    items.sort((a, b) => {
      if (a.keywordBoost !== b.keywordBoost) return a.keywordBoost ? -1 : 1;
      return b.ts - a.ts;
    });
    return items;
  }, [articles, telegramPosts, youtubeVideos, readKeySet, highlightTags]);

  const highlightItems = useMemo(() => {
    if (unifiedUnread.length > 0) {
      // Pick up to 3 diverse highlights (favoring distinct platforms when available)
      const picked: typeof unifiedUnread = [];
      const usedPlatforms = new Set<MediaPlatform>();
      for (const item of unifiedUnread) {
        if (picked.length >= 2) break;
        if (!usedPlatforms.has(item.platform)) {
          picked.push(item);
          usedPlatforms.add(item.platform);
        }
      }
      for (const item of unifiedUnread) {
        if (picked.length >= 3) break;
        if (!picked.some((p) => p.article.articleKey === item.article.articleKey)) {
          picked.push(item);
        }
      }
      return picked;
    }
    return [];
  }, [unifiedUnread]);

  const socialItems = useMemo(() => {
    const out: Array<{ article: Article; platform: MediaPlatform; ts: number }> = [];
    for (const t of telegramPosts.slice(0, 4)) {
      out.push({ article: t, platform: 'telegram', ts: Date.parse(t.publishedAt) || 0 });
    }
    for (const y of youtubeVideos.slice(0, 4)) {
      out.push({ article: y, platform: 'youtube', ts: Date.parse(y.publishedAt) || 0 });
    }
    out.sort((a, b) => b.ts - a.ts);
    return out.slice(0, 4);
  }, [telegramPosts, youtubeVideos]);

  const continueItems = useMemo(
    () =>
      savedArticles
        .filter((a) => !readKeySet.has(a.articleKey))
        .slice(0, 3),
    [savedArticles, readKeySet]
  );

  const unreadNewsCount = unifiedUnread.length;

  const renderSection = (sectionId: DashboardSectionId) => {
    if (!dashboardPrefs.visibleSections[sectionId]) return null;

    if (sectionId === 'stats') {
      const progress = todayReading.articles / Math.max(1, todayReading.articles + unreadNewsCount);
      const duration = todayReading.seconds < 60 && todayReading.seconds > 0 ? '<1 min' : Math.floor(todayReading.seconds / 60) + ' min';
      const metricClass = 'min-h-[54px] text-left px-3 flex flex-col justify-center gap-1 min-w-0 rounded-xl hover:bg-pal-lilac/20 dark:hover:bg-white/[0.04]';
      return (
        <section key="stats" aria-label="Riepilogo rapido" className="rounded-3xl bg-white dark:bg-pal-dark-card border border-black/[0.06] dark:border-white/[0.06] p-3">
          <div className="grid grid-cols-3 divide-x divide-black/[0.06] dark:divide-white/[0.07]">
            <button type="button" onClick={onOpenUnread} className={metricClass}>
              <span className="text-[11px] sm:text-xs text-pal-muted dark:text-pal-lilac">Da leggere</span>
              <span className="text-[24px] sm:text-[28px] font-bold leading-none tabular-nums text-pal-royal dark:text-pal-amethyst">{unreadNewsCount}</span>
            </button>
            <button type="button" onClick={onOpenReadingStats} className={metricClass}>
              <span className="text-[11px] sm:text-xs text-pal-muted dark:text-pal-lilac">Letti oggi</span>
              <span className="text-[24px] sm:text-[28px] font-bold leading-none tabular-nums text-pal-deep dark:text-white">{trackingEnabled ? todayReading.articles : '—'}</span>
            </button>
            <button type="button" onClick={onOpenReadingStats} className={metricClass}>
              <span className="text-[11px] sm:text-xs text-pal-muted dark:text-pal-lilac">Tempo oggi</span>
              <span className="text-[21px] sm:text-[26px] font-bold leading-none tabular-nums text-pal-deep dark:text-white whitespace-nowrap">{trackingEnabled ? duration : '—'}</span>
            </button>
          </div>
          {trackingEnabled && todayReading.articles + unreadNewsCount > 0 && <div role="progressbar" aria-label="Letture registrate oggi rispetto a letture di oggi e notizie ancora da leggere" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} className="mt-3 mx-2 h-1.5 rounded-full bg-pal-lilac/45 dark:bg-white/10 overflow-hidden"><div className="h-full rounded-full bg-pal-royal dark:bg-pal-amethyst" style={{width: `${progress * 100}%`}}/></div>}
        </section>
      );
    }

    if (sectionId === 'digest') {
      if (!latestDigest) return null;
      const date = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(latestDigest.createdAt));
      return (
        <button type="button" key="digest" onClick={() => onOpenDigest(latestDigest)}
          className="w-full flex items-center gap-3 p-3.5 text-left rounded-2xl bg-pal-lilac/35 dark:bg-pal-amethyst/10 hover:bg-pal-lilac/55 dark:hover:bg-pal-amethyst/15 transition-colors">
          <span className="w-10 h-10 rounded-xl bg-white/70 dark:bg-white/[0.06] text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0"><Newspaper className="w-5 h-5"/></span>
          <span className="flex-1 min-w-0"><span className="block font-semibold text-sm text-pal-deep dark:text-white">{latestDigest.scheduled ? 'Il tuo digest' : 'Anteprima digest'}</span>
            <span className="block text-xs text-pal-muted dark:text-pal-lilac mt-0.5">{date}{latestDigest.items.length > 0 ? ` · ${latestDigest.items.length} ${latestDigest.items.length === 1 ? 'notizia' : 'notizie'}` : ''}</span></span>
          <ChevronRight className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0"/>
        </button>
      );
    }

    if (sectionId === 'highlights') {
      return (
        <section
          key="highlights"
          aria-labelledby="today-highlights-heading"
          className="rounded-3xl bg-white dark:bg-[#1F1926] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden"
        >
          <button
            type="button"
            onClick={() => onOpenFeed('all')}
            className="w-full flex items-center justify-between px-4 sm:px-5 pt-4 pb-3 text-left hover:opacity-85 transition-opacity min-h-[48px]"
          >
            <h2
              id="today-highlights-heading"
              className="font-editorial text-[20px] font-semibold tracking-tight text-pal-deep dark:text-white"
            >
              In evidenza
            </h2>
            <span className="text-xs font-semibold text-pal-royal dark:text-pal-amethyst">Tutti</span>
            <ChevronRight className="w-5 h-5 text-pal-deep/70 dark:text-[#CFC8DA] shrink-0" />
          </button>

          {highlightItems.length === 0 ? (
            <div className="px-4 sm:px-5 pb-5 pt-1 text-sm text-pal-muted dark:text-[#B9B0C7]">
              Nessuna nuova notizia da leggere al momento.
            </div>
          ) : (
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {highlightItems.map(({ article, platform, keywordBoost }) => {
                const isSaved = savedKeySet.has(article.articleKey);
                return (
                  <SwipeArticleCard key={article.articleKey} minimal read={readKeySet.has(article.articleKey)} saved={isSaved} onToggleRead={() => onToggleRead(article)} onToggleSave={() => onToggleSave(article)} onLongPress={() => onArticleActions(article)}>
                  <article
                    className="flex items-start gap-3 px-4 sm:px-5 py-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenArticle(article)}
                      className="flex items-start gap-3 min-w-0 flex-1 text-left group focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst rounded-2xl"
                    >
                      <SafeThumb
                        src={article.imageUrl}
                        alt={article.title}
                        platform={platform}
                      />
                      <div className="min-w-0 flex-1 pt-0.5">
                        <h3 className="text-[15.5px] sm:text-[16px] font-semibold leading-snug text-pal-deep dark:text-[#F4EFFA] line-clamp-2 group-hover:text-pal-royal dark:group-hover:text-[#D2B2F8] transition-colors">
                          {article.title}
                        </h3>
                        <div className="mt-2 flex items-center gap-1.5 text-[12px] text-pal-muted dark:text-[#B9B0C7] truncate">
                          <PlatformIcon platform={platform} />
                          <span className="truncate">{article.sourceName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="whitespace-nowrap">
                            {formatRelativeTimeIt(article.publishedAt)}
                          </span>
                          {keywordBoost && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-pal-royal dark:text-[#D2B2F8] font-medium whitespace-nowrap">
                                Parola chiave
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                    <div className="flex flex-col shrink-0">
                    <button
                      data-no-article-gesture
                      type="button"
                      onClick={() => onToggleSave(article)}
                      aria-label={isSaved ? 'Rimuovi dai salvati' : 'Salva articolo'}
                      className={`inline-flex items-center justify-center min-h-[40px] min-w-[40px] -mr-2 rounded-xl transition-colors shrink-0 ${
                        isSaved
                          ? 'text-pal-royal dark:text-[#D2B2F8]'
                          : 'text-pal-muted/75 dark:text-[#A89FBB] hover:text-pal-deep dark:hover:text-white'
                      }`}
                    >
                      <Bookmark className={`w-[19px] h-[19px] ${isSaved ? 'fill-current' : ''}`} />
                    </button>
                    <button data-no-article-gesture type="button" aria-label="Altre azioni articolo" onClick={() => onArticleActions(article)} className="min-w-[40px] min-h-[36px] -mr-2 rounded-xl flex items-center justify-center text-pal-muted dark:text-pal-lilac"><MoreHorizontal className="w-5 h-5"/></button>
                    </div>
                  </article>
                  </SwipeArticleCard>
                );
              })}
            </div>
          )}
        </section>
      );
    }

    if (sectionId === 'drops') {
      if (amazonProducts.length === 0) return null;
      return (
        <section
          key="drops"
          aria-labelledby="today-drops-heading"
          className="rounded-3xl bg-white dark:bg-[#1F1926] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden"
        >
          <button
            type="button"
            onClick={() => onOpenSources('amazon')}
            className="w-full flex items-center justify-between px-4 sm:px-5 pt-4 pb-3 text-left hover:opacity-85 transition-opacity min-h-[48px]"
          >
            <h2
              id="today-drops-heading"
              className="inline-flex items-center gap-2 font-editorial text-[20px] font-semibold tracking-tight text-pal-deep dark:text-white"
            >
              <Tag className="w-5 h-5 text-[#22A853] dark:text-[#6AD985]" strokeWidth={2} aria-hidden="true" />
              <span>Prezzi in calo</span>
            </h2>
            <ChevronRight className="w-5 h-5 text-pal-deep/70 dark:text-[#CFC8DA] shrink-0" />
          </button>

          {priceDrops.length === 0 ? (
            <div className="px-4 sm:px-5 pb-5 pt-1 text-sm text-pal-muted dark:text-[#B9B0C7]">
              Nessun ribasso rilevato sui prodotti Amazon monitorati.
            </div>
          ) : (
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {priceDrops.slice(0, 3).map(({ product, currentPrice, previousPrice, discountPercent }) => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onOpenAmazonProduct(product.id)}
                  className="w-full flex items-center gap-3.5 px-4 sm:px-5 py-3.5 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
                >
                  <ProductThumb src={product.imageUrl} alt={product.title} />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[14.5px] sm:text-[15.5px] font-semibold leading-snug text-pal-deep dark:text-[#F4EFFA] line-clamp-2">
                      {product.title}
                    </h3>
                    <div className="mt-2 flex items-center flex-wrap gap-2">
                      <span className="text-[20px] sm:text-[22px] font-bold leading-none tabular-nums text-pal-deep dark:text-white">
                        {formatAmazonPrice(currentPrice, product.currency)}
                      </span>
                      {discountPercent !== null && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#6CD984] text-[#0E2F17] text-[12px] font-bold leading-tight tabular-nums">
                          -{discountPercent}%
                        </span>
                      )}
                      {previousPrice !== null && (
                        <span className="text-[13px] line-through tabular-nums text-pal-muted dark:text-[#9F95B0]">
                          {formatAmazonPrice(previousPrice, product.currency)}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (sectionId === 'social') {
      if (socialItems.length === 0) return null;
      return (
        <section
          key="social"
          aria-labelledby="today-social-heading"
          className="rounded-3xl bg-white dark:bg-[#1F1926] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden"
        >
          <button
            type="button"
            onClick={() => onOpenFeed('telegram')}
            className="w-full flex items-center justify-between px-4 sm:px-5 pt-4 pb-3 text-left hover:opacity-85 transition-opacity min-h-[48px]"
          >
            <h2
              id="today-social-heading"
              className="font-editorial text-[19px] font-semibold tracking-tight text-pal-deep dark:text-white"
            >
              Telegram e YouTube
            </h2>
            <ChevronRight className="w-5 h-5 text-pal-deep/70 dark:text-[#CFC8DA] shrink-0" />
          </button>
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
            {socialItems.map(({ article, platform }) => (
              <SwipeArticleCard key={article.articleKey} minimal read={readKeySet.has(article.articleKey)} saved={savedKeySet.has(article.articleKey)} onToggleRead={() => onToggleRead(article)} onToggleSave={() => onToggleSave(article)} onLongPress={() => onArticleActions(article)}>
              <div className="flex items-center px-4 sm:px-5 gap-1">
              <button
                type="button"
                onClick={() => onOpenArticle(article)}
                className="flex flex-1 min-w-0 items-center gap-3 py-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <SafeThumb
                  src={article.imageUrl}
                  alt={article.title}
                  platform={platform}
                  aspectClass="w-[82px] h-[54px]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold leading-snug text-pal-deep dark:text-[#F4EFFA] line-clamp-2">
                    {article.title}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-pal-muted dark:text-[#B9B0C7] truncate">
                    <PlatformIcon platform={platform} className="w-3 h-3" />
                    <span className="truncate">{article.sourceName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">
                      {formatRelativeTimeIt(article.publishedAt)}
                    </span>
                  </p>
                </div>
              </button>
              <button type="button" data-no-article-gesture aria-label="Altre azioni articolo" onClick={() => onArticleActions(article)} className="min-w-[36px] min-h-[44px] flex items-center justify-center text-pal-muted dark:text-pal-lilac"><MoreHorizontal className="w-5 h-5"/></button>
              </div>
              </SwipeArticleCard>
            ))}
          </div>
        </section>
      );
    }

    if (sectionId === 'continueReading') {
      if (continueItems.length === 0) return null;
      return (
        <section
          key="continueReading"
          aria-labelledby="today-continue-heading"
          className="rounded-3xl bg-white dark:bg-[#1F1926] border border-black/[0.06] dark:border-white/[0.06] overflow-hidden"
        >
          <button
            type="button"
            onClick={onOpenSaved}
            className="w-full flex items-center justify-between px-4 sm:px-5 pt-4 pb-3 text-left hover:opacity-85 transition-opacity min-h-[48px]"
          >
            <h2
              id="today-continue-heading"
              className="font-editorial text-[19px] font-semibold tracking-tight text-pal-deep dark:text-white"
            >
              Da continuare a leggere
            </h2>
            <ChevronRight className="w-5 h-5 text-pal-deep/70 dark:text-[#CFC8DA] shrink-0" />
          </button>
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
            {continueItems.map((art) => (
              <SwipeArticleCard key={art.articleKey} minimal read={readKeySet.has(art.articleKey)} saved={savedKeySet.has(art.articleKey)} onToggleRead={() => onToggleRead(art)} onToggleSave={() => onToggleSave(art)} onLongPress={() => onArticleActions(art)}>
              <div className="flex items-center px-4 sm:px-5 gap-1">
              <button
                type="button"
                onClick={() => onOpenArticle(art)}
                className="flex flex-1 min-w-0 items-center justify-between gap-3 py-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold text-pal-deep dark:text-[#F4EFFA] line-clamp-2 leading-snug">
                    {art.title}
                  </p>
                  <p className="mt-1 text-[12px] text-pal-muted dark:text-[#B9B0C7] truncate">
                    {art.sourceName} · {art.readMinutes} min
                  </p>
                </div>
                <Bookmark className="w-4 h-4 fill-current text-pal-royal dark:text-[#D2B2F8] shrink-0" />
              </button>
              <button type="button" data-no-article-gesture aria-label="Altre azioni articolo" onClick={() => onArticleActions(art)} className="min-w-[36px] min-h-[44px] flex items-center justify-center text-pal-muted dark:text-pal-lilac"><MoreHorizontal className="w-5 h-5"/></button>
              </div>
              </SwipeArticleCard>
            ))}
          </div>
        </section>
      );
    }

    if (sectionId === 'shortcuts') {
      const topFeeds = enabledRssFeeds.slice(0, 6);
      if (topFeeds.length === 0) return null;
      return (
        <section key="shortcuts" aria-labelledby="today-shortcuts-heading" className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2
              id="today-shortcuts-heading"
              className="font-editorial text-[17px] font-semibold text-pal-deep dark:text-white"
            >
              Fonti preferite
            </h2>
            <button
              type="button"
              onClick={() => onOpenSources('rss')}
              className="text-xs font-semibold text-pal-royal dark:text-[#D2B2F8] hover:underline whitespace-nowrap"
            >
              Gestisci
            </button>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {topFeeds.map((feed) => (
              <button
                key={feed.id}
                type="button"
                onClick={() => onSelectSourceShortcut(feed.id)}
                className="inline-flex items-center gap-2 px-3.5 min-h-[42px] rounded-2xl bg-white dark:bg-[#1F1926] border border-black/[0.06] dark:border-white/[0.07] text-[13px] font-medium text-pal-deep dark:text-[#ECE6F6] hover:border-pal-amethyst/50 transition-colors whitespace-nowrap shrink-0"
              >
                <Rss className="w-3.5 h-3.5 text-[#F28C28] shrink-0" aria-hidden="true" />
                <span>{feed.name}</span>
              </button>
            ))}
          </div>
        </section>
      );
    }

    return null;
  };

  return (
    <div className="space-y-4 pb-2">
      <header className="flex items-center justify-between gap-2 pt-1">
        <h1 className="font-editorial text-[34px] sm:text-[38px] font-bold tracking-tight text-pal-deep dark:text-white">Oggi</h1>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Cerca in FeedMiao"
            title="Ricerca universale"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-2xl text-pal-deep dark:text-[#ECE6F6] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
          >
            <Search className="w-[21px] h-[21px]" strokeWidth={1.9} />
          </button>
          <button type="button" onClick={onOpenReadingStats} aria-label="Statistiche di lettura" title="Statistiche di lettura"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-2xl text-pal-royal dark:text-pal-amethyst hover:bg-pal-lilac/25 dark:hover:bg-white/[0.08] transition-colors">
            <BarChart3 className="w-[21px] h-[21px]" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Impostazioni"
            title="Impostazioni"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-2xl text-pal-deep dark:text-[#ECE6F6] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
          >
            <Settings className="w-[21px] h-[21px]" strokeWidth={1.9} />
          </button>
        </div>
      </header>
      <div className="flex items-center justify-between gap-2 px-0.5 -mt-2">
        <p className="text-sm text-pal-muted dark:text-pal-lilac">{dateLabel}</p>
        <button
          type="button"
          onClick={() => setCustomizing((prev) => !prev)}
          aria-expanded={customizing}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-[12.5px] font-medium text-pal-muted dark:text-[#C5BCCF] hover:text-pal-deep dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Personalizza</span>
        </button>
      </div>

      {/* Optional subtle broken-feed alert */}
      {health.failing.length > 0 && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-500/25 px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onOpenSources('rss')}
            className="flex items-center gap-2.5 text-left min-w-0 flex-1"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="text-[13px] font-medium text-amber-900 dark:text-amber-100 truncate">
              {health.failing.length === 1
                ? `1 fonte non risponde (${health.failing[0].name})`
                : `${health.failing.length} fonti non rispondono al momento`}
            </span>
          </button>
          <button
            type="button"
            onClick={onRetryFeeds}
            className="text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline whitespace-nowrap shrink-0"
          >
            Riprova
          </button>
        </div>
      )}

      {/* Customizable Dashboard Panel */}
      {customizing && (
        <section
          aria-label="Personalizza schermata Oggi"
          className="rounded-3xl bg-white dark:bg-[#1F1926] border border-pal-lilac dark:border-[#D2B2F8]/30 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-pal-deep dark:text-white">
                Sezioni visibili in Oggi
              </h2>
              <p className="text-xs text-pal-muted dark:text-[#B9B0C7]">
                Scegli quali blocchi mostrare e in quale ordine.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCustomizing(false)}
              aria-label="Chiudi personalizzazione"
              className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl text-pal-muted hover:text-pal-deep dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
            {dashboardPrefs.sectionOrder.map((id, idx) => {
              const meta = DASHBOARD_SECTION_META[id];
              const enabled = dashboardPrefs.visibleSections[id];
              return (
                <div key={id} className="flex items-center justify-between gap-3 py-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDashboardPrefs({
                        ...dashboardPrefs,
                        visibleSections: {
                          ...dashboardPrefs.visibleSections,
                          [id]: !enabled,
                        },
                      })
                    }
                    className="flex items-center gap-3 text-left min-w-0 flex-1"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-5 w-9 rounded-full transition-colors relative shrink-0 ${
                        enabled
                          ? 'bg-pal-royal dark:bg-[#D2B2F8]'
                          : 'bg-black/15 dark:bg-white/15'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white dark:bg-[#1A1026] transition-transform ${
                          enabled ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-pal-deep dark:text-white truncate">
                        {meta.label}
                      </p>
                      <p className="text-[11.5px] text-pal-muted dark:text-[#B9B0C7] truncate">
                        {meta.description}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() =>
                        onUpdateDashboardPrefs(moveDashboardSection(dashboardPrefs, id, -1))
                      }
                      aria-label={`Sposta ${meta.label} in alto`}
                      className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-lg text-pal-muted hover:bg-black/[0.05] dark:hover:bg-white/[0.08] disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === dashboardPrefs.sectionOrder.length - 1}
                      onClick={() =>
                        onUpdateDashboardPrefs(moveDashboardSection(dashboardPrefs, id, 1))
                      }
                      aria-label={`Sposta ${meta.label} in basso`}
                      className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-lg text-pal-muted hover:bg-black/[0.05] dark:hover:bg-white/[0.08] disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Render sections in user's chosen order (2-column grid on desktop!) */}
      <div className="space-y-4">
        {dashboardPrefs.sectionOrder.map((id) => renderSection(id))}
      </div>
    </div>
  );
}
