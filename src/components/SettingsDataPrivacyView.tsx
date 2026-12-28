import { useState } from 'react';
import {
  ArrowLeft,
  Brush,
  ChevronRight,
  FileText,
  Folder,
  Loader2,
  Trash2,
} from 'lucide-react';
import { formatBytesIt } from '../lib/appUpdater';
import { getArchiveStorageBytes } from '../lib/articleArchive';
import {
  clearSafeCaches,
  getCacheUsageSummary,
  type CacheUsageSummary,
} from '../lib/performancePrefs';
import type { FeedSource } from '../types/feed';

interface SettingsDataPrivacyViewProps {
  feeds: FeedSource[];
  articlesCount: number;
  savedCount: number;
  loadingFeeds: boolean;
  onRefreshFeeds: () => void;
  onClearArchive: () => void;
  onAfterClearCache?: () => void;
  onBack: () => void;
}

export function SettingsDataPrivacyView({
  feeds,
  articlesCount,
  savedCount,
  loadingFeeds,
  onRefreshFeeds,
  onClearArchive,
  onAfterClearCache,
  onBack,
}: SettingsDataPrivacyViewProps) {
  const [cacheSummary, setCacheSummary] = useState<CacheUsageSummary>(() =>
    getCacheUsageSummary()
  );
  const [showCacheDetails, setShowCacheDetails] = useState(false);
  const [showOfflineDetails, setShowOfflineDetails] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const [confirmClearArchive, setConfirmClearArchive] = useState(false);
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);

  const archiveBytes = getArchiveStorageBytes();

  const handleClearTempCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);
    setCacheNotice(null);
    try {
      const result = await clearSafeCaches();
      onAfterClearCache?.();
      setCacheSummary(getCacheUsageSummary());
      const parts: string[] = [];
      if (result.freedBytes > 0) parts.push(`liberati ${formatBytesIt(result.freedBytes)}`);
      if (result.clearedNativeWebCache) parts.push('svuotata cache WebView');
      if (result.clearedBrowserCacheStorage) parts.push('svuotata cache browser');
      setCacheNotice(
        parts.length > 0
          ? `Cache pulita (${parts.join(', ')}). Preferiti e articoli offline conservati.`
          : 'La cache temporanea è già pulita. Preferiti e articoli offline conservati.'
      );
    } finally {
      setClearingCache(false);
    }
  };

  const rowClass =
    'w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst';

  return (
    <section className="max-w-2xl mx-auto space-y-5 pb-6">
      {/* Header */}
      <header className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Torna alle opzioni"
          className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] -ml-2.5 rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
        >
          <ArrowLeft className="w-5 h-5" strokeWidth={2} />
        </button>
        <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
          Archiviazione e cache
        </h1>
      </header>

      {/* ARCHIVIAZIONE */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Archiviazione
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          <div>
            <button
              type="button"
              aria-expanded={showCacheDetails}
              onClick={() => setShowCacheDetails((v) => !v)}
              className={rowClass}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Folder
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                  Cache temporanea
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  {formatBytesIt(cacheSummary.totalBytes)}
                </span>
                <ChevronRight
                  className={`w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0 transition-transform ${
                    showCacheDetails ? 'rotate-90' : ''
                  }`}
                />
              </div>
            </button>

            {showCacheDetails && (
              <div className="px-4 pb-3 pt-1 text-xs text-pal-muted dark:text-pal-lilac/85 space-y-1 bg-pal-mist/45 dark:bg-white/[0.02]">
                <p>
                  Telegram {formatBytesIt(cacheSummary.telegramPostsBytes)} · YouTube{' '}
                  {formatBytesIt(cacheSummary.youtubeVideosBytes)} · Log e aggiornamenti{' '}
                  {formatBytesIt(cacheSummary.miscCacheBytes)}
                  {cacheSummary.hasNativeWebCache ? ' · Cache immagini WebView' : ''}
                </p>
                <p>
                  Protetti dalla pulizia: {savedCount}{' '}
                  {savedCount === 1 ? 'preferito' : 'preferiti'} e {articlesCount}{' '}
                  {articlesCount === 1 ? 'articolo offline' : 'articoli offline'}.
                </p>
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              aria-expanded={showOfflineDetails}
              onClick={() => setShowOfflineDetails((v) => !v)}
              className={rowClass}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <FileText
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                  Articoli offline
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  {articlesCount}
                </span>
                <ChevronRight
                  className={`w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0 transition-transform ${
                    showOfflineDetails ? 'rotate-90' : ''
                  }`}
                />
              </div>
            </button>

            {showOfflineDetails && (
              <div className="px-4 pb-3 pt-1 text-xs text-pal-muted dark:text-pal-lilac/85 flex flex-wrap items-center justify-between gap-2 bg-pal-mist/45 dark:bg-white/[0.02]">
                <span>
                  {articlesCount}{' '}
                  {articlesCount === 1 ? 'articolo memorizzato' : 'articoli memorizzati'}
                  {archiveBytes > 0 ? ` · circa ${formatBytesIt(archiveBytes)}` : ''}
                </span>
                {feeds.some((f) => f.enabled) && (
                  <button
                    type="button"
                    onClick={onRefreshFeeds}
                    disabled={loadingFeeds}
                    className="font-semibold text-pal-royal dark:text-pal-amethyst hover:underline disabled:opacity-45"
                  >
                    {loadingFeeds ? 'Aggiornamento…' : 'Aggiorna feed'}
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleClearTempCache()}
            disabled={clearingCache}
            className={`${rowClass} disabled:opacity-55`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              {clearingCache ? (
                <Loader2 className="w-[19px] h-[19px] animate-spin text-pal-royal dark:text-pal-amethyst shrink-0" />
              ) : (
                <Brush
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
              )}
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                {clearingCache ? 'Pulizia cache…' : 'Pulisci cache'}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              setArchiveNotice(null);
              if (articlesCount === 0) {
                setArchiveNotice('L’archivio articoli offline è già vuoto.');
                setConfirmClearArchive(false);
                return;
              }
              setConfirmClearArchive((prev) => !prev);
            }}
            className={rowClass}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Trash2
                className="w-[19px] h-[19px] text-rose-600 dark:text-rose-400 shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-rose-600 dark:text-rose-400 truncate">
                Svuota archivio offline
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
          </button>
        </div>

        <p className="px-1 pt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/80">
          La pulizia della cache non elimina preferiti o articoli offline.
        </p>

        {confirmClearArchive && articlesCount > 0 && (
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-rose-300/70 dark:border-rose-500/35 p-4 space-y-3">
            <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
              Vuoi svuotare i <strong>{articlesCount}</strong> articoli memorizzati offline? Siti RSS, tag, preferiti e statistiche di lettura non verranno eliminati.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearArchive();
                  setConfirmClearArchive(false);
                  setArchiveNotice('Archivio offline svuotato.');
                }}
                className="flex-1 inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
              >
                Svuota archivio
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearArchive(false)}
                className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-medium text-pal-deep dark:text-pal-mist"
              >
                Annulla
              </button>
            </div>
          </div>
        )}

        {cacheNotice && (
          <p
            role="status"
            className="rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] px-3.5 py-2.5 text-xs text-pal-deep dark:text-pal-mist"
          >
            {cacheNotice}
          </p>
        )}

        {archiveNotice && (
          <div
            role="status"
            className="rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] px-3.5 py-2.5 text-xs text-pal-deep dark:text-pal-mist flex items-center justify-between gap-3"
          >
            <span>{archiveNotice}</span>
            {feeds.some((f) => f.enabled) && (
              <button
                type="button"
                onClick={() => {
                  setArchiveNotice(null);
                  onRefreshFeeds();
                }}
                disabled={loadingFeeds}
                className="font-semibold text-pal-royal dark:text-pal-amethyst hover:underline whitespace-nowrap disabled:opacity-45"
              >
                Ricarica ora
              </button>
            )}
          </div>
        )}
      </div>

    </section>
  );
}
