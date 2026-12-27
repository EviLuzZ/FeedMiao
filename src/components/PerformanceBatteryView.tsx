import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BatteryCharging,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Leaf,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { formatBytesIt } from '../lib/appUpdater';
import { useBackHandler } from '../lib/backNavigation';
import {
  AUTO_REFRESH_OPTIONS,
  BACKGROUND_INTERVAL_OPTIONS,
  getNotificationPermissionState,
  requestNotificationPermission,
  type AutoRefreshMinutes,
  type BackgroundIntervalMinutes,
  type NotificationSettings,
} from '../lib/notifications';
import {
  IMAGE_LOADING_OPTIONS,
  POWER_PROFILES,
  applyPowerProfileToNotificationSettings,
  clearSafeCaches,
  describeStandbyBucketIt,
  detectMatchingPowerProfile,
  formatItalianDateTime,
  getCacheUsageSummary,
  loadPerformancePrefs,
  openAndroidAppDetailsSettings,
  openAndroidBatterySettings,
  readPowerDiagnostics,
  savePerformancePrefs,
  shouldAutoLoadImages,
  type CacheUsageSummary,
  type ImageLoadingMode,
  type PerformancePreferences,
  type PowerDiagnostics,
  type PowerProfileId,
} from '../lib/performancePrefs';
import type { PerformanceSubSection } from '../lib/settingsPrefs';
import { formatRelativeTimeIt } from '../types/feed';

interface PerformanceBatteryViewProps {
  initialSection?: PerformanceSubSection;
  notificationSettings: NotificationSettings;
  onUpdateNotificationSettings: (next: NotificationSettings) => void;
  lastFeedSuccessAt: string | null;
  loadingFeeds: boolean;
  onRefreshFeeds: () => void;
  savedCount: number;
  offlineArticlesCount: number;
  onAfterClearCache?: () => void;
  onOpenDataPrivacy?: () => void;
  onBack: () => void;
}

type FrequencyPickerId = 'autoRefresh' | 'backgroundInterval' | null;

function ProfileIcon({ id }: { id: PowerProfileId }) {
  if (id === 'saver') return <Leaf className="w-4 h-4" aria-hidden="true" />;
  if (id === 'reactive') return <Zap className="w-4 h-4" aria-hidden="true" />;
  return <BatteryCharging className="w-4 h-4" aria-hidden="true" />;
}

function ToggleSwitch({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
        checked
          ? 'bg-pal-royal dark:bg-pal-amethyst'
          : 'bg-pal-lilac/80 dark:bg-white/[0.18]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg shadow-xs transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

function StatusRow({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone: 'ok' | 'warn' | 'bad' | 'neutral';
  hint?: string;
}) {
  const toneClass =
    tone === 'ok'
      ? 'text-emerald-700 dark:text-[#6CD984]'
      : tone === 'warn'
        ? 'text-amber-700 dark:text-amber-300'
        : tone === 'bad'
          ? 'text-rose-700 dark:text-rose-300'
          : 'text-pal-muted dark:text-pal-lilac/80';

  return (
    <div className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[13.5px] font-semibold text-pal-deep dark:text-pal-mist leading-snug">
          {label}
        </p>
        {hint && (
          <p className="mt-0.5 text-[12px] text-pal-muted dark:text-pal-lilac/80 leading-snug">
            {hint}
          </p>
        )}
      </div>
      <span className={`text-[12.5px] font-semibold whitespace-nowrap shrink-0 ${toneClass}`}>
        {value}
      </span>
    </div>
  );
}

function formatAutoRefreshCompact(minutes: AutoRefreshMinutes): string {
  if (minutes === 5) return '5 min';
  if (minutes === 10) return '10 min';
  return 'Manuale';
}

export function PerformanceBatteryView({
  initialSection = 'menu',
  notificationSettings,
  onUpdateNotificationSettings,
  lastFeedSuccessAt,
  loadingFeeds,
  onRefreshFeeds,
  savedCount,
  offlineArticlesCount,
  onAfterClearCache,
  onOpenDataPrivacy,
  onBack,
}: PerformanceBatteryViewProps) {
  const [section, setSection] = useState<PerformanceSubSection>(initialSection);
  const [activePicker, setActivePicker] = useState<FrequencyPickerId>(null);
  const [prefs, setPrefs] = useState<PerformancePreferences>(() => loadPerformancePrefs());
  const [diagnostics, setDiagnostics] = useState<PowerDiagnostics>(() => readPowerDiagnostics());
  const [cacheSummary, setCacheSummary] = useState<CacheUsageSummary>(() =>
    getCacheUsageSummary()
  );
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheMessage, setCacheMessage] = useState<string | null>(null);

  useEffect(() => {
    setSection(initialSection);
    setActivePicker(null);
  }, [initialSection]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [section]);

  useBackHandler(activePicker !== null, 80, () => {
    setActivePicker(null);
    return true;
  });

  useBackHandler(section !== 'menu' && activePicker === null, 70, () => {
    setSection('menu');
    return true;
  });

  useEffect(() => {
    if (!activePicker) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActivePicker(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePicker]);

  const refreshDiagnostics = useCallback(() => {
    setDiagnostics(readPowerDiagnostics());
    setCacheSummary(getCacheUsageSummary());
  }, []);

  useEffect(() => {
    refreshDiagnostics();
    const onFocus = () => refreshDiagnostics();
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onFocus);
    window.addEventListener('offline', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onFocus);
      window.removeEventListener('offline', onFocus);
    };
  }, [refreshDiagnostics, notificationSettings]);

  const activeMatchingProfile = detectMatchingPowerProfile(
    notificationSettings,
    prefs.imageLoadingMode
  );

  const handleSelectProfile = (profileId: PowerProfileId) => {
    const profileDef = POWER_PROFILES.find((p) => p.id === profileId);
    if (!profileDef) return;
    const nextPrefs: PerformancePreferences = {
      profile: profileId,
      imageLoadingMode: profileDef.imageLoadingMode,
    };
    setPrefs(nextPrefs);
    savePerformancePrefs(nextPrefs);
    const nextNotif = applyPowerProfileToNotificationSettings(notificationSettings, profileId);
    onUpdateNotificationSettings(nextNotif);
    window.setTimeout(refreshDiagnostics, 180);
  };

  const handleSelectImageMode = (mode: ImageLoadingMode) => {
    const nextPrefs: PerformancePreferences = {
      ...prefs,
      imageLoadingMode: mode,
    };
    setPrefs(nextPrefs);
    savePerformancePrefs(nextPrefs);
  };

  const handleToggleBackground = async () => {
    const nextEnabled = !(notificationSettings.backgroundEnabled !== false);
    onUpdateNotificationSettings({
      ...notificationSettings,
      backgroundEnabled: nextEnabled,
    });
    if (nextEnabled && getNotificationPermissionState() === 'default') {
      await requestNotificationPermission();
    }
  };

  const handleClearCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);
    setCacheMessage(null);
    try {
      const result = await clearSafeCaches();
      onAfterClearCache?.();
      refreshDiagnostics();
      const parts: string[] = [];
      if (result.freedBytes > 0) {
        parts.push(`liberati ${formatBytesIt(result.freedBytes)}`);
      }
      if (result.clearedNativeWebCache) {
        parts.push('svuotata cache WebView e HTTP');
      }
      if (result.clearedBrowserCacheStorage) {
        parts.push('svuotata cache locale del browser');
      }
      setCacheMessage(
        parts.length > 0
          ? `Cache pulita (${parts.join(', ')}). Preferiti e articoli offline intatti.`
          : 'La cache temporanea era già pulita. Preferiti e articoli offline intatti.'
      );
    } finally {
      setClearingCache(false);
    }
  };

  const imagesCurrentlyAuto = shouldAutoLoadImages(prefs.imageLoadingMode, diagnostics.network);
  const bgIntervalMin: BackgroundIntervalMinutes =
    notificationSettings.backgroundIntervalMinutes === 15 ||
    notificationSettings.backgroundIntervalMinutes === 60
      ? notificationSettings.backgroundIntervalMinutes
      : 30;
  const bgEnabled = notificationSettings.backgroundEnabled !== false;
  const bgWifiOnly = notificationSettings.backgroundWifiOnly === true;

  /* -------------------------------------------------------------------------- */
  /* SUB-SCREEN: AGGIORNAMENTI                                                  */
  /* -------------------------------------------------------------------------- */

  if (section === 'updates') {
    return (
      <section className="max-w-2xl mx-auto space-y-5 pb-6">
        <header className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setSection('menu')}
            aria-label="Torna a Prestazioni e batteria"
            className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] -ml-2.5 rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <ArrowLeft className="w-5 h-5" strokeWidth={2} />
          </button>
          <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
            Aggiornamenti
          </h1>
        </header>

        {/* AGGIORNAMENTO AUTOMATICO */}
        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Aggiornamento automatico
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
            <button
              type="button"
              onClick={() => setActivePicker('autoRefresh')}
              className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Clock
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                  Frequenza
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  {formatAutoRefreshCompact(notificationSettings.autoRefreshMinutes)}
                </span>
                <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
              </div>
            </button>

            <button
              type="button"
              onClick={onRefreshFeeds}
              disabled={loadingFeeds}
              className="w-full px-4 py-3 min-h-[56px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] disabled:opacity-60 flex items-center gap-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
            >
              <RefreshCw
                className={`w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0 ${
                  loadingFeeds ? 'animate-spin' : ''
                }`}
                strokeWidth={1.8}
              />
              <div className="min-w-0">
                <p className="text-[14.5px] font-medium text-pal-royal dark:text-pal-amethyst leading-snug">
                  {loadingFeeds ? 'Aggiornamento in corso…' : 'Aggiorna ora'}
                </p>
                <p className="text-[12px] text-pal-muted dark:text-pal-lilac/80 leading-snug">
                  {lastFeedSuccessAt
                    ? `Ultimo: ${formatRelativeTimeIt(lastFeedSuccessAt)}`
                    : 'Nessun aggiornamento completato'}
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* APP CHIUSA */}
        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            App chiusa
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
            <div className="px-4 py-3 min-h-[50px] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <BatteryCharging
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                  Controllo in background
                </span>
              </div>
              <ToggleSwitch
                checked={bgEnabled}
                label="Controllo in background"
                onToggle={() => void handleToggleBackground()}
              />
            </div>

            <button
              type="button"
              onClick={() => setActivePicker('backgroundInterval')}
              disabled={!bgEnabled}
              className={`w-full px-4 py-3 min-h-[50px] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
                bgEnabled
                  ? 'hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06]'
                  : 'opacity-50 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Clock
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                  Frequenza
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  {bgIntervalMin} min
                </span>
                <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
              </div>
            </button>

            <div className="px-4 py-3 min-h-[50px] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <Wifi
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                  Solo sotto Wi-Fi
                </span>
              </div>
              <ToggleSwitch
                checked={bgWifiOnly}
                label="Solo sotto Wi-Fi"
                onToggle={() =>
                  onUpdateNotificationSettings({
                    ...notificationSettings,
                    backgroundWifiOnly: !bgWifiOnly,
                  })
                }
              />
            </div>
          </div>

          <div className="px-1 pt-0.5 space-y-1">
            <p className="text-[12px] leading-relaxed text-pal-muted dark:text-pal-lilac/80">
              Controllo prezzi Amazon in background: ogni 3 ore al massimo.
            </p>
            <p className="text-[11.5px] leading-relaxed text-pal-muted/85 dark:text-pal-lilac/70">
              Ottimizzato per batteria, risparmio energetico e smartwatch compatibili. Gli intervalli in background possono essere posticipati dal sistema operativo.
            </p>
          </div>
        </div>

        {/* Single-choice frequency picker modal */}
        {activePicker && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={
              activePicker === 'autoRefresh'
                ? 'Frequenza aggiornamento automatico'
                : 'Frequenza controllo in background'
            }
            onClick={() => setActivePicker(null)}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/70 dark:border-white/[0.1] overflow-hidden shadow-lg"
            >
              <div className="px-4 py-3.5 border-b border-pal-lilac/45 dark:border-white/[0.08]">
                <h3 className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  {activePicker === 'autoRefresh'
                    ? 'Aggiornamento automatico'
                    : 'Frequenza controllo in background'}
                </h3>
              </div>

              <div
                role="radiogroup"
                className="divide-y divide-pal-lilac/40 dark:divide-white/[0.07]"
              >
                {activePicker === 'autoRefresh'
                  ? AUTO_REFRESH_OPTIONS.map((opt) => {
                      const active = notificationSettings.autoRefreshMinutes === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            onUpdateNotificationSettings({
                              ...notificationSettings,
                              autoRefreshMinutes: opt.id as AutoRefreshMinutes,
                            });
                            setActivePicker(null);
                          }}
                          className="w-full px-4 py-3 min-h-[50px] flex items-center justify-between gap-3 text-left hover:bg-pal-mist/60 dark:hover:bg-white/[0.05] transition-colors"
                        >
                          <span
                            className={`text-[14.5px] ${
                              active
                                ? 'font-semibold text-pal-royal dark:text-pal-amethyst'
                                : 'font-medium text-pal-deep dark:text-pal-mist'
                            }`}
                          >
                            {opt.label}
                          </span>
                          {active && (
                            <Check
                              className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0"
                              strokeWidth={2.5}
                            />
                          )}
                        </button>
                      );
                    })
                  : BACKGROUND_INTERVAL_OPTIONS.map((opt) => {
                      const active = bgIntervalMin === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            onUpdateNotificationSettings({
                              ...notificationSettings,
                              backgroundIntervalMinutes: opt.id as BackgroundIntervalMinutes,
                            });
                            setActivePicker(null);
                          }}
                          className="w-full px-4 py-3 min-h-[50px] flex items-center justify-between gap-3 text-left hover:bg-pal-mist/60 dark:hover:bg-white/[0.05] transition-colors"
                        >
                          <div className="min-w-0">
                            <span
                              className={`text-[14.5px] ${
                                active
                                  ? 'font-semibold text-pal-royal dark:text-pal-amethyst'
                                  : 'font-medium text-pal-deep dark:text-pal-mist'
                              }`}
                            >
                              {opt.label}
                            </span>
                            <span className="ml-2 text-xs text-pal-muted dark:text-pal-lilac/80">
                              {opt.hint}
                            </span>
                          </div>
                          {active && (
                            <Check
                              className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0"
                              strokeWidth={2.5}
                            />
                          )}
                        </button>
                      );
                    })}
              </div>

              <div className="p-2 border-t border-pal-lilac/45 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setActivePicker(null)}
                  className="w-full min-h-[44px] rounded-xl text-sm font-medium text-pal-muted dark:text-pal-lilac hover:bg-pal-mist/60 dark:hover:bg-white/[0.05] transition-colors"
                >
                  Chiudi
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  /* -------------------------------------------------------------------------- */
  /* MAIN PRESTAZIONI E BATTERIA SCREEN                                         */
  /* -------------------------------------------------------------------------- */

  const networkLabel =
    !diagnostics.network.online
      ? 'Offline'
      : diagnostics.network.transport === 'wifi'
        ? 'Wi-Fi'
        : diagnostics.network.transport === 'ethernet'
          ? 'Ethernet'
          : diagnostics.network.transport === 'cellular'
            ? 'Rete mobile'
            : diagnostics.network.isMetered
              ? 'Rete a consumo'
              : 'Connesso';

  const bgStatusBadge = (() => {
    if (!bgEnabled) {
      return {
        label: 'Disattivati',
        tone: 'neutral' as const,
        detail: 'I controlli in background sono spenti; gli aggiornamenti avvengono ad app aperta.',
      };
    }
    if (!diagnostics.isAndroidNative) {
      return {
        label: `Attivo in app (${notificationSettings.autoRefreshMinutes > 0 ? `ogni ${notificationSettings.autoRefreshMinutes} min` : 'solo manuale'})`,
        tone: 'ok' as const,
        detail: 'Il controllo periodico a schermo spento tramite JobScheduler è attivo sull’app Android.',
      };
    }
    if (diagnostics.backgroundRestricted) {
      return {
        label: 'Limitato da Android',
        tone: 'bad' as const,
        detail: 'Android impedisce l’esecuzione in background per questa app.',
      };
    }
    if (diagnostics.powerSaveMode) {
      return {
        label: 'In pausa (Risparmio energetico)',
        tone: 'warn' as const,
        detail: 'FeedMiao sospende i controlli finché il risparmio energetico di sistema è attivo.',
      };
    }
    if (diagnostics.notificationsAllowed === false) {
      return {
        label: 'In pausa (Notifiche bloccate)',
        tone: 'warn' as const,
        detail: 'Senza permesso notifiche i controlli in background restano fermi per risparmiare batteria.',
      };
    }
    if (diagnostics.jobScheduled) {
      return {
        label: `Attivo ogni ${bgIntervalMin} min`,
        tone: 'ok' as const,
        detail: notificationSettings.backgroundWifiOnly
          ? 'Pianificato da Android (solo su Wi-Fi non a consumo).'
          : 'Pianificato da Android su Wi-Fi e rete mobile.',
      };
    }
    return {
      label: 'In attesa di fonti/avvisi',
      tone: 'neutral' as const,
      detail: 'Il job Android si attiva automaticamente quando hai tag, prodotti Amazon o riepilogo attivo.',
    };
  })();

  const standbyInfo = describeStandbyBucketIt(diagnostics.appStandbyBucket);
  const lastBgBestMs = diagnostics.lastBgSuccessMs || diagnostics.lastBgRunMs;
  const hasPowerWarning =
    diagnostics.isAndroidNative &&
    (diagnostics.backgroundRestricted === true ||
      diagnostics.ignoringBatteryOptimizations === false ||
      diagnostics.powerSaveMode === true ||
      standbyInfo.severity !== 'ok' ||
      diagnostics.notificationsAllowed === false);

  const updatesCompactSummary = `${formatAutoRefreshCompact(notificationSettings.autoRefreshMinutes)} · ${
    bgEnabled ? `${bgIntervalMin} min` : 'BG off'
  }`;

  return (
    <section className="max-w-2xl mx-auto space-y-5 pb-6">
      <header className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Torna alle opzioni"
            className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] -ml-2.5 rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <ArrowLeft className="w-5 h-5" strokeWidth={2} />
          </button>
          <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
            Prestazioni e batteria
          </h1>
        </div>

        <button
          type="button"
          onClick={refreshDiagnostics}
          aria-label="Aggiorna diagnostica"
          title="Aggiorna stato"
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] text-pal-deep dark:text-pal-mist hover:border-pal-amethyst/45 transition-colors shrink-0"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </header>

      {/* Sottosezione dedicata: Aggiornamenti */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Aggiornamenti
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
          <button
            type="button"
            onClick={() => setSection('updates')}
            className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <RefreshCw
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Aggiornamenti
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                {updatesCompactSummary}
              </span>
              <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
            </div>
          </button>
        </div>
      </div>

      {/* Profilo energetico */}
      <div className="space-y-1.5">
        <div className="px-1 flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Profilo energetico
          </h2>
          {!activeMatchingProfile && (
            <span className="text-[11px] font-semibold text-pal-royal dark:text-pal-amethyst">
              Personalizzato
            </span>
          )}
        </div>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {POWER_PROFILES.map((profile) => {
              const isSelected = activeMatchingProfile === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => handleSelectProfile(profile.id)}
                  aria-pressed={isSelected}
                  className={`text-left rounded-xl p-3 border transition-colors flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'bg-pal-royal/10 dark:bg-pal-amethyst/18 border-pal-royal dark:border-pal-amethyst'
                      : 'bg-pal-mist/55 dark:bg-pal-dark-bg/50 border-pal-lilac/65 dark:border-white/[0.08] hover:border-pal-amethyst/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[13.5px] font-semibold ${
                        isSelected
                          ? 'text-pal-royal dark:text-pal-amethyst'
                          : 'text-pal-deep dark:text-pal-mist'
                      }`}
                    >
                      <ProfileIcon id={profile.id} />
                      <span>{profile.label}</span>
                    </span>
                    {isSelected ? (
                      <span className="h-4 w-4 rounded-full bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg inline-flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5" strokeWidth={3} />
                      </span>
                    ) : (
                      <span className="text-[11px] text-pal-muted dark:text-pal-lilac/75">
                        {profile.tagline}
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] leading-snug text-pal-muted dark:text-pal-lilac/85">
                    {profile.behavior}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Stato effettivo */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Stato sincronizzazione
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-pal-royal dark:text-pal-amethyst" aria-hidden="true" />
            <span className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
              Stato attuale
            </span>
          </div>

          <div className="divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
            <StatusRow
              label="Controllo in background"
              value={bgStatusBadge.label}
              tone={bgStatusBadge.tone}
              hint={bgStatusBadge.detail}
            />
            <StatusRow
              label="Ultimo aggiornamento feed"
              value={formatItalianDateTime(lastFeedSuccessAt)}
              tone={lastFeedSuccessAt ? 'ok' : 'neutral'}
              hint={
                lastFeedSuccessAt
                  ? `Rilevato ${formatRelativeTimeIt(lastFeedSuccessAt)}`
                  : 'Nessun aggiornamento completato in questa sessione'
              }
            />
            <StatusRow
              label="Ultimo ciclo in background"
              value={lastBgBestMs > 0 ? formatItalianDateTime(lastBgBestMs) : 'Non ancora eseguito'}
              tone={lastBgBestMs > 0 ? 'ok' : 'neutral'}
              hint={
                diagnostics.isAndroidNative
                  ? diagnostics.lastBgStatus === 'skipped_battery_saver'
                    ? 'Ultimo ciclo saltato per Risparmio energetico attivo.'
                    : diagnostics.lastBgStatus === 'skipped_network'
                      ? 'Ultimo ciclo rimandato in attesa di Wi-Fi.'
                      : diagnostics.lastBgStatus === 'skipped_notifications'
                        ? 'Ultimo ciclo saltato perché le notifiche sono bloccate.'
                        : lastBgBestMs > 0
                          ? `Completato ${formatRelativeTimeIt(new Date(lastBgBestMs).toISOString())}`
                          : 'Il primo ciclo avviene automaticamente alla prossima finestra Android.'
                  : 'Disponibile sull’app Android installata.'
              }
            />
          </div>
        </div>
      </div>

      {/* Immagini in base alla connessione */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Immagini e rete
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ImageIcon
                className="w-4 h-4 text-pal-royal dark:text-pal-amethyst mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  Immagini in base alla connessione
                </p>
                <p className="text-xs text-pal-muted dark:text-pal-lilac/80">
                  Puoi sempre caricare una singola miniatura con un tocco.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2.5 py-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg text-pal-deep dark:text-pal-mist shrink-0">
              {diagnostics.network.online ? (
                <Wifi className="w-3.5 h-3.5 text-pal-royal dark:text-pal-amethyst" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-rose-500" />
              )}
              <span>{networkLabel}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {IMAGE_LOADING_OPTIONS.map((opt) => {
              const active = prefs.imageLoadingMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectImageMode(opt.id)}
                  aria-pressed={active}
                  className={`text-left rounded-xl p-3 border transition-colors ${
                    active
                      ? 'bg-pal-royal/10 dark:bg-pal-amethyst/18 border-pal-royal dark:border-pal-amethyst'
                      : 'bg-pal-mist/55 dark:bg-pal-dark-bg/50 border-pal-lilac/65 dark:border-white/[0.08] hover:border-pal-amethyst/45'
                  }`}
                >
                  <p
                    className={`text-[13px] font-semibold ${
                      active
                        ? 'text-pal-royal dark:text-pal-amethyst'
                        : 'text-pal-deep dark:text-pal-mist'
                    }`}
                  >
                    {opt.label}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-snug text-pal-muted dark:text-pal-lilac/80">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>

          <p className="text-[12px] text-pal-muted dark:text-pal-lilac/80 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              Stato attuale:{' '}
              <strong className="text-pal-deep dark:text-pal-mist font-semibold">
                {imagesCurrentlyAuto
                  ? 'download automatico attivo'
                  : 'immagini scaricate solo su richiesta'}
              </strong>
              {diagnostics.network.saveData ? ' (Risparmio dati di sistema attivo)' : ''}.
            </span>
          </p>
        </div>
      </div>

      {/* Diagnostica restrizioni energetiche Android */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Diagnostica Android
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            {hasPowerWarning ? (
              <AlertTriangle
                className="w-4 h-4 text-amber-500 mt-0.5 shrink-0"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="w-4 h-4 text-emerald-600 dark:text-[#6CD984] mt-0.5 shrink-0"
                aria-hidden="true"
              />
            )}
            <div>
              <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Restrizioni energetiche Android
              </p>
              <p className="text-xs text-pal-muted dark:text-pal-lilac/80">
                {diagnostics.isAndroidNative
                  ? `${diagnostics.deviceLabel}${diagnostics.androidSdkInt ? ` · Android API ${diagnostics.androidSdkInt}` : ''}`
                  : 'I vincoli batteria Android vengono verificati direttamente sul dispositivo installato.'}
              </p>
            </div>
          </div>

          {diagnostics.isAndroidNative ? (
            <>
              <div className="divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
                <StatusRow
                  label="Ottimizzazione batteria"
                  value={
                    diagnostics.ignoringBatteryOptimizations === true
                      ? 'Senza restrizioni'
                      : 'Ottimizzata da Android'
                  }
                  tone={diagnostics.ignoringBatteryOptimizations === true ? 'ok' : 'warn'}
                  hint={
                    diagnostics.ignoringBatteryOptimizations === true
                      ? 'Android non interrompe i controlli programmati di FeedMiao.'
                      : 'Impostare «Senza restrizioni» rende gli avvisi più puntuali.'
                  }
                />
                <StatusRow
                  label="Risparmio energetico di sistema"
                  value={diagnostics.powerSaveMode ? 'Attivo' : 'Disattivo'}
                  tone={diagnostics.powerSaveMode ? 'warn' : 'ok'}
                  hint={
                    diagnostics.powerSaveMode
                      ? 'I controlli automatici sono sospesi per proteggere la batteria.'
                      : 'Nessun blocco da risparmio energetico.'
                  }
                />
                <StatusRow
                  label="Restrizioni in background"
                  value={diagnostics.backgroundRestricted ? 'Bloccato' : 'Consentito'}
                  tone={diagnostics.backgroundRestricted ? 'bad' : 'ok'}
                  hint={
                    diagnostics.backgroundRestricted
                      ? 'Sblocca l’uso in background nei dettagli app di Android.'
                      : 'L’app può eseguire brevi sincronizzazioni periodiche.'
                  }
                />
                <StatusRow
                  label="Fascia standby Android"
                  value={standbyInfo.label}
                  tone={standbyInfo.severity}
                  hint={standbyInfo.hint}
                />
                <StatusRow
                  label="Permesso notifiche"
                  value={diagnostics.notificationsAllowed ? 'Attivo' : 'Disattivato'}
                  tone={diagnostics.notificationsAllowed ? 'ok' : 'warn'}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openAndroidBatterySettings()}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Impostazioni batteria</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAndroidAppDetailsSettings()}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/65 dark:border-white/[0.1] text-pal-deep dark:text-pal-mist text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Dettagli app Android</span>
                </button>
              </div>
            </>
          ) : (
            <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/80">
              Su Android questa sezione rileva in tempo reale ottimizzazione batteria, risparmio energetico, fascia standby e JobScheduler con accesso diretto alle impostazioni del dispositivo.
            </p>
          )}
        </div>
      </div>

      {/* Pulizia cache (collegamento a Dati e privacy per evitare duplicazioni) */}
      {onOpenDataPrivacy ? (
        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Archiviazione
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
            <button
              type="button"
              onClick={onOpenDataPrivacy}
              className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Trash2
                  className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                  strokeWidth={1.8}
                />
                <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                  Pulizia cache e archivio
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  {formatBytesIt(cacheSummary.totalBytes)}
                </span>
                <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
              </div>
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Pulizia cache
              </h2>
              <p className="text-xs text-pal-muted dark:text-pal-lilac/80">
                Elimina solo file temporanei{cacheSummary.hasNativeWebCache ? ' e cache immagini WebView' : ''}.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-pal-royal dark:text-pal-amethyst tabular-nums shrink-0">
              {formatBytesIt(cacheSummary.totalBytes)}
            </span>
          </div>

          <div className="rounded-xl bg-emerald-500/[0.08] dark:bg-[#6CD984]/[0.1] border border-emerald-500/20 p-3 flex items-start gap-2.5">
            <ShieldCheck
              className="w-4 h-4 text-emerald-700 dark:text-[#6CD984] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="text-xs text-pal-deep dark:text-[#E5F7EA] leading-snug">
              <strong>Dati protetti:</strong> {savedCount}{' '}
              {savedCount === 1 ? 'preferito' : 'preferiti'} e {offlineArticlesCount}{' '}
              {offlineArticlesCount === 1 ? 'articolo offline' : 'articoli offline'} non vengono mai eliminati.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleClearCache()}
            disabled={clearingCache}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg text-xs font-semibold disabled:opacity-50"
          >
            {clearingCache ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Trash2 className="w-4 h-4" />
            )}
            <span>{clearingCache ? 'Pulizia…' : 'Pulisci cache'}</span>
          </button>

          {cacheMessage && (
            <p role="status" className="text-xs font-medium text-emerald-700 dark:text-[#6CD984]">
              {cacheMessage}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
