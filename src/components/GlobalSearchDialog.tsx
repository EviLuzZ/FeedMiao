import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, ExternalLink, Loader2, Newspaper, Search, Send, ShoppingBag, Video, X } from 'lucide-react';
import { useBackHandler } from '../lib/backNavigation';
import { fetchBatchFeeds } from '../lib/clientRss';
import { formatAmazonPrice, type AmazonProduct } from '../lib/amazon';
import { articleMatchesMutedKeyword } from '../lib/readerTools';
import { searchContent, type SearchScope } from '../lib/globalSearch';
import { isSafeHttpUrl, type Article, type FeedSource } from '../types/feed';

interface Props {
  rss: readonly Article[];
  telegram: readonly Article[];
  saved: readonly Article[];
  amazon: readonly AmazonProduct[];
  youtubeFeeds: readonly FeedSource[];
  mutedKeywords: readonly string[];
  onClose: () => void;
  onOpenArticle: (article: Article) => void;
  onOpenProduct: (id: string) => void;
}

const scopes: { id: SearchScope; label: string }[] = [
  { id: 'all', label: 'Tutti' },
  { id: 'rss', label: 'RSS' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'amazon', label: 'Amazon' },
  { id: 'saved', label: 'Salvati' },
];
const icons = { rss: Newspaper, telegram: Send, youtube: Video, amazon: ShoppingBag, saved: Bookmark };

export function GlobalSearchDialog({ rss, telegram, saved, amazon, youtubeFeeds, mutedKeywords, onClose, onOpenArticle, onOpenProduct }: Props) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [videos, setVideos] = useState<Article[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [limit, setLimit] = useState(40);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const enabledVideos = useMemo(() => youtubeFeeds.filter((f) => f.enabled), [youtubeFeeds]);
  useBackHandler(true, 90, () => { onClose(); return true; });

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => { previous?.focus(); };
  }, []);
  const searchVideos = query.trim().length > 0 && (scope === 'all' || scope === 'youtube');
  useEffect(() => {
    if (!searchVideos || enabledVideos.length === 0) return;
    let active = true;
    const controller = new AbortController();
    setLoadingVideos(true);
    setVideoError(false);
    // One loading operation per search session, not per keystroke. Respect the API batch limit.
    void (async () => {
      const next: Article[] = [];
      let failed = false;
      for (let i = 0; i < enabledVideos.length && active; i += 30) {
        try {
          const result = await fetchBatchFeeds(enabledVideos.slice(i, i + 30), false, controller.signal);
          next.push(...result.articles);
          failed ||= result.feedStatuses?.some((s) => !s.ok) ?? false;
        } catch { failed = true; }
      }
      if (active) {
        setVideos(next);
        setVideoError(failed);
        setLoadingVideos(false);
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [enabledVideos, searchVideos]);

  const results = useMemo(() => searchContent(query, scope, {
    rss: rss.filter((a) => !articleMatchesMutedKeyword(a, mutedKeywords)),
    telegram: telegram.filter((a) => !articleMatchesMutedKeyword(a, mutedKeywords)),
    youtube: videos.filter((a) => !articleMatchesMutedKeyword(a, mutedKeywords)),
    saved,
    amazon,
  }), [query, scope, rss, telegram, videos, saved, amazon, mutedKeywords]);

  return (
    <div className="fixed inset-0 z-[80] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="global-search-title"
        className="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac dark:border-pal-amethyst/30 shadow-2xl overflow-hidden safe-pb"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
          if (e.key !== 'Tab') return;
          const items = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href]');
          if (!items?.length) return;
          const first = items[0], last = items[items.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }}>
        <div className="h-1.5 pastel-ribbon shrink-0" />
        <div className="p-4 border-b border-pal-lilac/60 dark:border-pal-amethyst/25 space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="global-search-title" className="font-editorial text-xl font-semibold">Cerca in FeedMiao</h2>
            <button type="button" onClick={onClose} aria-label="Chiudi ricerca" className="h-10 w-10 rounded-xl flex items-center justify-center hover:bg-pal-lilac/30"><X className="w-5 h-5" /></button>
          </div>
          <div className="relative">
            <Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-pal-amethyst" />
            <input ref={inputRef} type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(40); }} placeholder="Titolo, argomento, canale o prodotto…" aria-label="Ricerca universale"
              className="w-full h-12 pl-10 pr-3 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/35 focus:outline-none focus:ring-2 focus:ring-pal-amethyst text-sm" />
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar" aria-label="Tipo di contenuto">
            {scopes.map(({ id, label }) => <button key={id} type="button" aria-pressed={scope === id} onClick={() => { setScope(id); setLimit(40); }}
              className={`shrink-0 rounded-xl px-3 py-2 text-xs font-semibold border ${scope === id ? 'bg-pal-royal border-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg' : 'bg-white dark:bg-pal-dark-bg border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist'}`}>{label}</button>)}
          </div>
        </div>
        <div className="overflow-y-auto min-h-0 p-4 space-y-2" aria-live="polite">
          {!query.trim() ? <p className="py-8 text-center text-sm text-pal-muted dark:text-pal-lilac">Cerca tra i contenuti caricati, gli articoli salvati e i prodotti monitorati.</p> : <>
            <p className="text-xs text-pal-muted dark:text-pal-lilac">{results.length} {results.length === 1 ? 'risultato' : 'risultati'}{loadingVideos && searchVideos ? ' · Caricamento YouTube…' : ''}</p>
            {loadingVideos && searchVideos && <Loader2 className="w-4 h-4 animate-spin text-pal-amethyst" />}
            {videoError && searchVideos && <p className="text-xs text-pal-muted dark:text-pal-lilac">Alcuni video non sono disponibili: gli altri risultati restano consultabili.</p>}
            {results.length === 0 && !(loadingVideos && searchVideos) && <p className="py-7 text-center text-sm text-pal-muted dark:text-pal-lilac">Nessun risultato. Prova con altre parole.</p>}
            {results.slice(0, limit).map((result) => {
              const Icon = icons[result.kind];
              const isAmazon = result.kind === 'amazon';
              const isVideo = result.kind === 'youtube';
              const className = "w-full flex items-center gap-3 p-3 rounded-xl border border-pal-lilac/70 dark:border-pal-amethyst/25 bg-white dark:bg-pal-dark-bg text-left hover:border-pal-amethyst focus-visible:outline-2 focus-visible:outline-pal-amethyst";
              const content = <>
                <Icon className="w-5 h-5 shrink-0 text-pal-royal dark:text-pal-lilac" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold line-clamp-2">{result.title}</span>
                  <span className="block text-xs text-pal-muted dark:text-pal-lilac truncate">{scopes.find((s) => s.id === result.kind)?.label} · {result.subtitle}{isAmazon ? ' · ' + formatAmazonPrice(result.product.currentPrice, result.product.currency) : ''}</span>
                </span>
                {isVideo && <ExternalLink className="w-4 h-4 shrink-0 text-pal-muted" />}
              </>;
              if (result.kind === 'youtube') {
                const link = result.article.link;
                if (!isSafeHttpUrl(link)) return <div key={result.key} className={className} aria-disabled="true">{content}</div>;
                return <a key={result.key} href={link} target="_blank" rel="noopener noreferrer" className={className}
                  onClick={event => {
                    if (window.FeedMiaoDesktop?.isDesktop) {
                      event.preventDefault();
                      void window.FeedMiaoDesktop.openExternal(link);
                    }
                  }}>{content}</a>;
              }
              return <button key={result.key} type="button" className={className} onClick={() => {
                onClose();
                if (result.kind === 'amazon') onOpenProduct(result.product.id);
                else onOpenArticle(result.article);
              }}>{content}</button>;
            })}
            {limit < results.length && <button type="button" onClick={() => setLimit((n) => n + 40)} className="w-full py-3 rounded-xl text-sm font-semibold text-pal-royal dark:text-pal-lilac">Mostra altri risultati</button>}
          </>}
        </div>
      </div>
    </div>
  );
}
