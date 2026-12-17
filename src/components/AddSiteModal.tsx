import React, { useState } from 'react';
import { Check, Globe, Loader2, Plus, Search, X } from 'lucide-react';
import {
  CATEGORIES,
  SUGGESTED_FEEDS,
  type DiscoveredFeed,
  type FeedSource,
} from '../types/feed';
import { SourceFavicon } from './ArticleImage';
import { apiUrl } from '../lib/api';

interface AddSiteModalProps {
  open: boolean;
  existingFeeds: FeedSource[];
  onClose: () => void;
  onRequestAddFeed: (
    feed: Omit<FeedSource, 'id' | 'enabled'> & { id?: string },
    onSuccess?: () => void
  ) => void;
}

export function AddSiteModal({
  open,
  existingFeeds,
  onClose,
  onRequestAddFeed,
}: AddSiteModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discovered, setDiscovered] = useState<DiscoveredFeed | null>(null);
  const [customName, setCustomName] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Notizie');

  if (!open) return null;

  const existingUrls = new Set(existingFeeds.map((f) => f.url.toLowerCase()));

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
        setDiscoverError(data.error || 'Impossibile trovare un feed RSS su questo sito.');
        return;
      }
      setDiscovered(data as DiscoveredFeed);
      setCustomName((data as DiscoveredFeed).name || '');
    } catch {
      setDiscoverError('Errore di rete durante la ricerca del feed. Riprova.');
    } finally {
      setDiscovering(false);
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
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-site-modal-title"
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200 dark:border-zinc-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-zinc-200/80 dark:border-zinc-800">
          <div>
            <h2
              id="add-site-modal-title"
              className="font-editorial text-xl font-semibold text-zinc-900 dark:text-zinc-50"
            >
              Aggiungi un sito
            </h2>
            <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
              Inserisci l’indirizzo di un sito web o un link RSS: verrà salvato nel tuo account Google.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <form onSubmit={handleDiscover} className="space-y-3">
            <label
              htmlFor="site-url-input"
              className="block text-sm font-medium text-zinc-800 dark:text-zinc-200"
            >
              Indirizzo del sito o feed RSS
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Globe
                  className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="site-url-input"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="es. ilpost.it, wired.it oppure https://sito.it/feed"
                  className="w-full h-11 pl-10 pr-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  autoFocus
                />
              </div>
              <button
                type="submit"
                disabled={discovering || !urlInput.trim()}
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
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
                className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {discoverError}
              </div>
            )}
          </form>

          {discovered && (
            <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <SourceFavicon
                  src={discovered.faviconUrl}
                  name={discovered.name}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      Feed RSS trovato
                    </p>
                    <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                      {discovered.sampleCount} articoli
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {discovered.feedUrl}
                  </p>
                  {discovered.sampleTitle && (
                    <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300 line-clamp-1">
                      Ultimo articolo: {discovered.sampleTitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-zinc-200/80 dark:border-zinc-800">
                <div>
                  <label
                    htmlFor="feed-display-name"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                  >
                    Nome del sito
                  </label>
                  <input
                    id="feed-display-name"
                    type="text"
                    maxLength={120}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-white dark:bg-[#16191F] border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="feed-category-select"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                  >
                    Categoria
                  </label>
                  <select
                    id="feed-category-select"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-white dark:bg-[#16191F] border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {CATEGORIES.map((cat) => (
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
                  className="px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-xl transition-colors"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAdd}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-medium hover:opacity-90 transition-opacity"
                >
                  <Plus className="w-4 h-4" />
                  <span>Aggiungi sito</span>
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Siti consigliati
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Seleziona uno o più siti per aggiungerli rapidamente al tuo elenco.
            </p>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SUGGESTED_FEEDS.map((site) => {
                const added = existingUrls.has(site.url.toLowerCase());
                return (
                  <button
                    key={site.id}
                    type="button"
                    disabled={added}
                    onClick={() => handleQuickAdd(site)}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors ${
                      added
                        ? 'bg-zinc-50 dark:bg-zinc-900/50 border-zinc-200/70 dark:border-zinc-800 text-zinc-400 cursor-default'
                        : 'bg-white dark:bg-[#16191F] border-zinc-200 dark:border-zinc-800 hover:border-blue-600 dark:hover:border-blue-500 text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SourceFavicon
                        src={site.faviconUrl}
                        name={site.name}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">
                          {site.name}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400">
                          {site.category}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0">
                      {added ? (
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Plus className="w-4 h-4 text-zinc-400" />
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
