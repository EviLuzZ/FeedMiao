import { type ChangeEvent, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brush,
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  FileText,
  Folder,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBytesIt } from '../lib/appUpdater';
import { getArchiveStorageBytes } from '../lib/articleArchive';
import {
  clearSafeCaches,
  getCacheUsageSummary,
  type CacheUsageSummary,
} from '../lib/performancePrefs';
import { downloadOpmlFile } from '../lib/readerTools';
import type { FeedSource } from '../types/feed';

interface SettingsDataPrivacyViewProps {
  trackingEnabled: boolean;
  onToggleTracking: (enabled: boolean) => void;
  readingSessionsCount: number;
  onClearStats: () => void;
  feeds: FeedSource[];
  articlesCount: number;
  savedCount: number;
  loadingFeeds: boolean;
  onRefreshFeeds: () => void;
  onExportBackup: () => { ok: boolean; message: string };
  onImportBackupText: (rawText: string) => { ok: boolean; message: string };
  onClearArchive: () => void;
  onAfterClearCache?: () => void;
  onBack: () => void;
}

export function SettingsDataPrivacyView({
  trackingEnabled, onToggleTracking, readingSessionsCount, onClearStats,
  feeds,
  articlesCount,
  savedCount,
  loadingFeeds,
  onRefreshFeeds,
  onExportBackup,
  onImportBackupText,
  onClearArchive,
  onAfterClearCache,
  onBack,
}: SettingsDataPrivacyViewProps) {
  const [confirmStatsReset, setConfirmStatsReset] = useState(false);
  const [statsNotice, setStatsNotice] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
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

  const handleExportJson = () => {
    const res = onExportBackup();
    setBackupNotice({ tone: res.ok ? 'ok' : 'error', text: res.message });
  };

  const handleExportOpml = () => {
    if (feeds.length === 0) {
      setBackupNotice({
        tone: 'error',
        text: 'Nessun sito RSS presente da esportare in OPML.',
      });
      return;
    }
    const res = downloadOpmlFile(feeds);
    setBackupNotice({ tone: res.ok ? 'ok' : 'error', text: res.message });
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 24 * 1024 * 1024) {
      setBackupNotice({ tone: 'error', text: 'Il file selezionato è troppo grande.' });
      return;
    }
    try {
      const text = await file.text();
      const res = onImportBackupText(text);
      setBackupNotice({ tone: res.ok ? 'ok' : 'error', text: res.message });
    } catch {
      setBackupNotice({
        tone: 'error',
        text: 'Impossibile leggere il file selezionato.',
      });
    }
  };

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
          Dati e privacy
        </h1>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.opml,.xml,application/json,text/xml,application/xml"
        onChange={handleFileSelected}
        className="hidden"
        aria-label="Seleziona file di backup FeedMiao o OPML"
      />

      {/* BACKUP E RIPRISTINO */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Backup e ripristino
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          <button type="button" onClick={handleExportJson} className={rowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Database
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Backup JSON
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
          </button>

          <button type="button" onClick={handleExportOpml} className={rowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <Upload
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Esporta OPML
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={rowClass}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Download
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Importa JSON / OPML
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
          </button>
        </div>

        {backupNotice && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed border ${
              backupNotice.tone === 'error'
                ? 'bg-rose-50 dark:bg-rose-500/12 border-rose-300/70 dark:border-rose-500/35 text-rose-800 dark:text-rose-200'
                : 'bg-white dark:bg-pal-dark-card border-pal-lilac/60 dark:border-white/[0.08] text-pal-deep dark:text-pal-mist'
            }`}
          >
            {backupNotice.text}
          </div>
        )}
      </div>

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

      <div id="reading-tracking" className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">Attività di lettura</h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
          <label className="flex items-center justify-between gap-3 p-4 cursor-pointer">
            <span><span className="block text-sm font-medium">Registra statistiche di lettura</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/80">I dati rimangono nel dispositivo.</span></span>
            <input type="checkbox" role="switch" checked={trackingEnabled} onChange={e => onToggleTracking(e.target.checked)} aria-label="Registra statistiche di lettura" className="appearance-none w-11 h-6 rounded-full bg-pal-lilac dark:bg-white/20 checked:bg-pal-royal dark:checked:bg-pal-amethyst relative shrink-0 after:content-[''] after:absolute after:top-1 after:left-1 after:w-4 after:h-4 after:bg-white after:rounded-full checked:after:translate-x-5" />
          </label>
          <div className="p-4 border-t border-pal-lilac/40 dark:border-white/10 space-y-2">
            {confirmStatsReset ? <>
              <p className="text-sm">Eliminare tutte le statistiche registrate? Preferiti e articoli non verranno modificati.</p>
              <div className="flex gap-2"><button type="button" className="min-h-[44px] px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg text-sm" onClick={()=>setConfirmStatsReset(false)}>Annulla</button><button type="button" className="min-h-[44px] px-3 rounded-xl bg-rose-700 text-white text-sm" onClick={()=>{onClearStats();setConfirmStatsReset(false);setStatsNotice('Statistiche azzerate.');}}>Azzera</button></div>
            </> : <button type="button" disabled={readingSessionsCount===0} onClick={()=>{setStatsNotice('');setConfirmStatsReset(true);}} className="text-sm font-medium text-rose-700 dark:text-rose-400 disabled:opacity-40 min-h-[32px]">Azzera statistiche</button>}
            {statsNotice && <p role="status" className="text-xs text-pal-muted dark:text-pal-lilac">{statsNotice}</p>}
          </div>
        </div>
      </div>

      {/* PRIVACY */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Privacy
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
          <a href="/privacy.html" className={rowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <ShieldCheck
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Informativa privacy
              </span>
            </div>
            <ExternalLink className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0" />
          </a>
        </div>
      </div>
    </section>
  );
}
