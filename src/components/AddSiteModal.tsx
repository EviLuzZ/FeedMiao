import React, { useEffect, useMemo, useState } from 'react';
import { Check, Globe, Loader2, Plus, Search, X } from 'lucide-react';
import {
  CATEGORIES,
  getSwatchByIndex,
  SUGGESTED_FEEDS,
  type DiscoveredFeed,
  type FeedSource,
} from '../types/feed';
import { SourceFavicon } from './ArticleImage';
import { apiUrl } from '../lib/api';
import { logAppError } from '../lib/errorLogger';

interface AddSiteModalProps {
  open: boolean;
  existingFeeds: FeedSource[];
  categories?: string[];
  isDriveConnected?: boolean;
  onClose: () => void;
  onRequestAddFeed: (
    feed: Omit<FeedSource, 'id' | 'enabled'> & { id?: string },
    onSuccess?: () => void
  ) => void;
}

export function AddSiteModal({
  open,
  existingFeeds,
  categories,
  isDriveConnected = false,
  onClose,
  onRequestAddFeed,
}: AddSiteModalProps) {
  const categoryOptions = useMemo(
    () => (categories && categories.length > 0 ? categories : [...CATEGORIES]),
    [categories]
  );
  const [urlInput, setUrlInput] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discovered, setDiscovered] = useState<DiscoveredFeed | null>(null);
  const [customName, setCustomName] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Notizie');

  const existingUrls = useMemo(
    () => new Set(existingFeeds.map((f) => f.url.toLowerCase())),
    [existingFeeds]
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;

    setDiscovering(true);
    setDiscoverError(null);
    setDiscovered(null);

    try {
      const response = await fetch(apiUrl('/api/rss/discover'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await response.json();
      if (!response.ok) {
        const msg = data.error || 'Impossibile trovare un feed RSS su questo sito.';
        setDiscoverError(msg);
        logAppError({
          source: 'rss',
          message: msg,
          details: trimmed,
        });
        return;
      }
      setDiscovered(data as DiscoveredFeed);
      setCustomName((data as DiscoveredFeed).name || '');
    } catch {
      const msg =
        'Impossibile analizzare automaticamente il sito. Puoi comunque aggiungerlo manualmente qui sotto.';
      setDiscoverError(msg);
      logAppError({
        source: 'network',
        message: 'Errore di connessione durante la ricerca del feed RSS',
        details: trimmed,
      });
    } finally {
      setDiscovering(false);
    }
  };

  const handleManualFallback = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    const normalizedUrl = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    try {
      const parsed = new URL(normalizedUrl);
      const cleanHost = parsed.hostname.replace(/^www\./, '');
      setDiscovered({
        feedUrl: parsed.toString(),
        siteUrl: parsed.origin,
        name: cleanHost,
        description: '',
        faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`,
        sampleCount: 0,
        sampleTitle: '',
      });
      setCustomName(cleanHost);
      setDiscoverError(null);
    } catch {
      setDiscoverError('Inserisci un indirizzo web valido (es. ilpost.it o https://sito.it/feed).');
    }
  };

  const handleConfirmAdd = () => {
    if (!discovered) return;
    onRequestAddFeed(
      {
        name: customName.trim() || discovered.name,
        url: discovered.feedUrl,
        siteUrl: discovered.siteUrl,
        category: selectedCategory,
        faviconUrl: discovered.faviconUrl,
      },
      () => {
        setUrlInput('');
        setDiscovered(null);
        setCustomName('');
        onClose();
      }
    );
  };

  const handleQuickAdd = (suggested: (typeof SUGGESTED_FEEDS)[number]) => {
    if (existingUrls.has(suggested.url.toLowerCase())) return;
    onRequestAddFeed(suggested);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-pal-dark-bg/60 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-site-modal-title"
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac dark:border-pal-amethyst/30 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full pastel-ribbon" aria-hidden="true" />

        <div className="flex items-center justify-between px-6 py-5 border-b border-pal-lilac/60 dark:border-pal-amethyst/20">
          <div>
            <h2
              id="add-site-modal-title"
              className="font-editorial text-xl font-semibold text-pal-deep dark:text-pal-mist"
            >
              Aggiungi un sito
            </h2>
            <p className="mt-0.5 text-sm text-pal-muted dark:text-pal-lilac">
              {isDriveConnected
                ? 'Inserisci l’indirizzo di un sito web o un link RSS: verrà salvato nel tuo account Google.'
                : 'Inserisci l’indirizzo di un sito web o un link RSS: lo trovi subito nel tuo feed.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <form onSubmit={handleDiscover} className="space-y-3">
            <label
              htmlFor="site-url-input"
              className="block text-sm font-medium text-pal-deep dark:text-pal-mist"
            >
              Indirizzo del sito o feed RSS
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Globe
                  className="w-4 h-4 text-pal-amethyst absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="site-url-input"
                  type="text"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (discoverError) setDiscoverError(null);
                  }}
                  placeholder="es. ilpost.it, wired.it oppure https://sito.it/feed"
                  className="w-full h-11 pl-10 pr-4 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/35 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                  autoFocus
                />
              </div>
              <button
                type="submit"
                disabled={discovering || !urlInput.trim()}
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-pal-mist dark:text-pal-dark-bg text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {discovering ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Ricerca…</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    <span>Cerca</span>
                  </>
                )}
              </button>
            </div>

            {discoverError && (
              <div
                role="alert"
                className="rounded-xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 px-4 py-3 text-sm text-pal-deep dark:text-pal-mist space-y-2"
              >
                <p>{discoverError}</p>
                {urlInput.trim() && (
                  <button
                    type="button"
                    onClick={handleManualFallback}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold underline underline-offset-2 text-pal-royal dark:text-pal-lilac"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Usa comunque questo indirizzo come feed RSS</span>
                  </button>
                )}
              </div>
            )}
          </form>

          {discovered && (
            <div className="rounded-2xl bg-white dark:bg-pal-deep/80 border border-pal-amethyst/55 dark:border-pal-amethyst/35 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <SourceFavicon
                  src={discovered.faviconUrl}
                  name={discovered.name}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                      Feed RSS pronto
                    </p>
                    {discovered.sampleCount > 0 && (
                      <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac shrink-0">
                        {discovered.sampleCount} articoli
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                    {discovered.feedUrl}
                  </p>
                  {discovered.sampleTitle && (
                    <p className="mt-2 text-xs text-pal-body dark:text-pal-dark-body line-clamp-1">
                      Ultimo articolo: {discovered.sampleTitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-pal-lilac/55 dark:border-pal-amethyst/20">
                <div>
                  <label
                    htmlFor="feed-display-name"
                    className="block text-xs font-medium text-pal-muted dark:text-pal-lilac mb-1"
                  >
                    Nome del sito
                  </label>
                  <input
                    id="feed-display-name"
                    type="text"
                    maxLength={120}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                  />
                </div>
                <div>
                  <label
                    htmlFor="feed-category-select"
                    className="block text-xs font-medium text-pal-muted dark:text-pal-lilac mb-1"
                  >
                    Categoria
                  </label>
                  <select
                    id="feed-category-select"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                  >
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDiscovered(null)}
                  className="px-4 py-2 text-sm font-medium text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist rounded-xl transition-colors"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAdd}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-pal-deep hover:bg-pal-royal dark:bg-pal-lilac dark:hover:bg-pal-mist text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Aggiungi sito</span>
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-pal-lilac/60 dark:border-pal-amethyst/20">
            <h3 className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
              Siti consigliati
            </h3>
            <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
              Seleziona uno o più siti per aggiungerli rapidamente al tuo elenco.
            </p>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SUGGESTED_FEEDS.map((site, idx) => {
                const added = existingUrls.has(site.url.toLowerCase());
                return (
                  <button
                    key={site.id}
                    type="button"
                    disabled={added}
                    onClick={() => handleQuickAdd(site)}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors ${
                      added
                        ? 'bg-pal-lilac/15 dark:bg-white/[0.04] border-pal-lilac/50 dark:border-pal-amethyst/20 text-pal-subtle cursor-default'
                        : getSwatchByIndex(idx).cardClass
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SourceFavicon
                        src={site.faviconUrl}
                        name={site.name}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                          {site.name}
                        </div>
                        <div className="text-xs text-pal-muted dark:text-pal-lilac">
                          {site.category}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0">
                      {added ? (
                        <Check className="w-4 h-4 text-pal-royal dark:text-pal-lilac" />
                      ) : (
                        <Plus className="w-4 h-4 text-pal-royal dark:text-pal-lilac" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
