import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  Compass,
  ExternalLink,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Video,
  X,
} from 'lucide-react';
import type { AmazonProduct } from '../lib/amazon';
import { useBackHandler } from '../lib/backNavigation';
import type { SavedArticle } from '../lib/savedArticles';
import type { TelegramChannel } from '../lib/telegram';
import {
  runUniversalSearch,
  type UniversalSearchItemType,
  type UniversalSearchResult,
  type UniversalSearchType,
} from '../lib/universalSearch';
import type { YouTubeVideoItem } from '../lib/youtube';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
  type FeedSource,
} from '../types/feed';

interface UniversalSearchModalProps {
  open: boolean;
  onClose: () => void;
  articles: readonly Article[];
  telegramPostsByChannel: Record<string, Article[]>;
  telegramChannels: readonly TelegramChannel[];
  youtubeVideos: readonly YouTubeVideoItem[];
  youtubeFeeds: readonly FeedSource[];
  savedArticles: readonly SavedArticle[];
  amazonProducts: readonly AmazonProduct[];
  onOpenArticle: (article: Article) => void;
  onOpenAmazonProduct: (productId: string) => void;
  onOpenYouTube: () => void;
}

const FILTER_META: ReadonlyArray<{
  id: UniversalSearchType;
  label: string;
}> = [
  { id: 'all', label: 'Tutti' },
  { id: 'rss', label: 'RSS' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'saved', label: 'Preferiti' },
  { id: 'amazon', label: 'Amazon' },
];

const TYPE_BADGE: Record<
  UniversalSearchItemType,
  { label: string; Icon: typeof Compass }
> = {
  rss: { label: 'RSS', Icon: Compass },
  telegram: { label: 'Telegram', Icon: Send },
  youtube: { label: 'YouTube', Icon: Video },
  saved: { label: 'Preferiti', Icon: Bookmark },
  amazon: { label: 'Amazon', Icon: ShoppingBag },
};

export function UniversalSearchModal({
  open,
  onClose,
  articles,
  telegramPostsByChannel,
  telegramChannels,
  youtubeVideos,
  youtubeFeeds,
  savedArticles,
  amazonProducts,
  onOpenArticle,
  onOpenAmazonProduct,
  onOpenYouTube,
}: UniversalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<UniversalSearchType>('all');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useBackHandler(open, 80, () => {
    onClose();
    return true;
  });

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const telegramPostsCount = useMemo(() => {
    let total = 0;
    for (const list of Object.values(telegramPostsByChannel)) {
      if (Array.isArray(list)) total += list.length;
    }
    return total;
  }, [telegramPostsByChannel]);

  const { results, counts } = useMemo(
    () =>
      runUniversalSearch(
        query,
        {
          articles,
          telegramPostsByChannel,
          telegramChannels,
          youtubeVideos,
          youtubeFeeds,
          savedArticles,
          amazonProducts,
        },
        filterType
      ),
    [
      query,
      articles,
      telegramPostsByChannel,
      telegramChannels,
      youtubeVideos,
      youtubeFeeds,
      savedArticles,
      amazonProducts,
      filterType,
    ]
  );

  if (!open) return null;

  const hasQuery = query.trim().length > 0;

  const handleSelectResult = (item: UniversalSearchResult) => {
    if (item.type === 'amazon' && item.amazonProduct) {
      onClose();
      onOpenAmazonProduct(item.amazonProduct.id);
      return;
    }
    if (item.type === 'youtube') {
      if (item.url && isSafeHttpUrl(item.url)) {
        window.open(item.url, '_blank', 'noopener,noreferrer');
      } else {
        onClose();
        onOpenYouTube();
      }
      return;
    }
    if (item.article) {
      onClose();
      onOpenArticle(item.article);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col sm:items-center sm:justify-start sm:pt-[8vh] bg-black/45 dark:bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Ricerca universale"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full h-full sm:h-auto sm:max-h-[82vh] sm:w-[92vw] sm:max-w-2xl bg-pal-mist dark:bg-pal-dark-bg sm:rounded-2xl sm:border sm:border-pal-lilac/80 sm:dark:border-pal-amethyst/35 shadow-2xl flex flex-col overflow-hidden safe-pt safe-pb">
        {/* Search Header */}
        <div className="p-3.5 sm:p-4 border-b border-pal-lilac/70 dark:border-pal-amethyst/25 bg-white dark:bg-pal-dark-card space-y-3 shrink-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-pal-amethyst absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cerca in RSS, Telegram, YouTube, preferiti, Amazon…"
                aria-label="Cerca in tutti i contenuti salvati localmente"
                className="w-full min-h-[44px] pl-10 pr-9 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
              />
              {hasQuery && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Cancella testo di ricerca"
                  className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-white/[0.08] absolute right-1.5 top-1/2 -translate-y-1/2"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi ricerca universale"
              className="inline-flex items-center justify-center min-h-[44px] px-3 rounded-xl text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-white/[0.08] transition-colors shrink-0"
            >
              Chiudi
            </button>
          </div>

          {/* Content-type Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filtra risultati per tipologia"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
          >
            {FILTER_META.map((tab) => {
              const active = filterType === tab.id;
              const count = counts[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilterType(tab.id)}
                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                    active
                      ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                      : 'bg-pal-mist/60 dark:bg-pal-dark-bg border-pal-lilac/70 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                  }`}
                >
                  <span>{tab.label}</span>
                  {hasQuery && (
                    <span className="font-mono tabular-nums opacity-80">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3">
          {!hasQuery ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 p-4 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-pal-royal dark:text-pal-lilac shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                    Ricerca locale e privata
                  </h2>
                  <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                    I risultati arrivano in tempo reale dai dati già presenti sul dispositivo. Nessuna parola viene inviata a server esterni.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[
                  { label: 'Articoli RSS', count: articles.length, Icon: Compass },
                  { label: 'Post Telegram', count: telegramPostsCount, Icon: Send },
                  {
                    label: 'Video YouTube',
                    count: youtubeVideos.length,
                    Icon: Video,
                  },
                  { label: 'Preferiti', count: savedArticles.length, Icon: Bookmark },
                  {
                    label: 'Prodotti Amazon',
                    count: amazonProducts.length,
                    Icon: ShoppingBag,
                  },
                ].map(({ label, count, Icon }) => (
                  <div
                    key={label}
                    className="rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/70 dark:border-pal-amethyst/22 p-3 flex items-center gap-2.5"
                  >
                    <Icon className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
                    <div className="min-w-0">
                      <p className="font-mono tabular-nums text-sm font-bold text-pal-deep dark:text-pal-mist">
                        {count}
                      </p>
                      <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate">
                        {label}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : results.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 p-8 text-center space-y-2">
              <p className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
                Nessun risultato per «{query.trim()}»
              </p>
              <p className="text-xs text-pal-muted dark:text-pal-lilac">
                {filterType !== 'all' && counts.all > 0
                  ? `Trovati ${counts.all} risultati nelle altre categorie.`
                  : 'Prova con parole chiave più brevi o diverse.'}
              </p>
              {filterType !== 'all' && counts.all > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterType('all')}
                  className="mt-2 inline-flex items-center justify-center min-h-[38px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold"
                >
                  Mostra tutti ({counts.all})
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac px-0.5">
                <span className="font-mono tabular-nums">{results.length}</span>{' '}
                {results.length === 1 ? 'risultato' : 'risultati'}
                {filterType === 'all' && counts.all > results.length
                  ? ` (su ${counts.all})`
                  : ''}
              </p>

              <div className="divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/20 rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 overflow-hidden">
                {results.map((item) => {
                  const meta = TYPE_BADGE[item.type];
                  const Icon = meta.Icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectResult(item)}
                      className="w-full p-3.5 text-left flex items-start gap-3 hover:bg-pal-mist/70 dark:hover:bg-white/[0.04] transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
                    >
                      <span className="h-8 w-8 rounded-lg bg-pal-royal/10 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac inline-flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </span>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-pal-muted dark:text-pal-lilac">
                          <span className="truncate font-medium">
                            {meta.label}
                            {item.subtitle ? ` · ${item.subtitle}` : ''}
                          </span>
                          {item.priceLabel ? (
                            <span className="font-mono tabular-nums font-semibold text-pal-deep dark:text-pal-mist shrink-0">
                              {item.priceLabel}
                            </span>
                          ) : item.publishedAt ? (
                            <span className="font-mono tabular-nums shrink-0">
                              {formatRelativeTimeIt(item.publishedAt)}
                            </span>
                          ) : null}
                        </div>

                        <p className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist line-clamp-2 leading-snug">
                          {item.title}
                        </p>

                        {item.snippet && (
                          <p className="text-xs text-pal-muted dark:text-pal-lilac line-clamp-1">
                            {item.snippet}
                          </p>
                        )}
                      </div>

                      {item.type === 'youtube' && item.url ? (
                        <ExternalLink className="w-4 h-4 text-pal-muted dark:text-pal-lilac shrink-0 mt-2" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-pal-amethyst dark:text-pal-lilac shrink-0 mt-2" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
