import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  Bell,
  BellOff,
  CheckCheck,
  Clock,
  FilterX,
  Layers,
  Newspaper,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import {
  AUTO_REFRESH_OPTIONS,
  BACKGROUND_INTERVAL_OPTIONS,
  getNotificationPermissionState,
  hasNativeBackgroundSync,
  hasNativeBackgroundDigest,
  normalizeTagLabel,
  openNativeBatterySettings,
  requestNotificationPermission,
  SUGGESTED_NOTIFICATION_TAGS,
  type AutoRefreshMinutes,
  type BackgroundIntervalMinutes,
  type NotificationSettings,
  type TagNotificationItem,
} from '../lib/notifications';
import {
  formatDigestTime,
  normalizeFilterKeyword,
  type DigestSettings,
} from '../lib/readerTools';
import { APP_ICON_URL, APP_NAME } from '../lib/appInfo';
import { formatRelativeTimeIt } from '../types/feed';

interface NotificationsViewProps {
  onBack?: () => void;
  alertsOnly?: boolean;
  onOpenNotificationSettings?: () => void;
  settings: NotificationSettings;
  onUpdateSettings: (next: NotificationSettings) => void;
  history: TagNotificationItem[];
  onMarkAllRead: () => void;
  onClearHistory: () => void;
  onOpenNotification: (item: TagNotificationItem) => void;
  availableCategories: string[];
  lastUpdated: string | null;
  loadingFeeds: boolean;
  onRefreshNow: () => void;
  showAppIcon?: boolean;
  digestSettings?: DigestSettings;
  onUpdateDigestSettings?: (next: DigestSettings) => void;
  onSendDigestNow?: () => boolean;
  mutedKeywords?: string[];
  onUpdateMutedKeywords?: (next: string[]) => void;
  groupDuplicates?: boolean;
  onToggleGroupDuplicates?: (enabled: boolean) => void;
}

export function NotificationsView({
  onBack,
  alertsOnly = false,
  onOpenNotificationSettings,
  settings,
  onUpdateSettings,
  history,
  onMarkAllRead,
  onClearHistory,
  onOpenNotification,
  availableCategories,
  lastUpdated,
  loadingFeeds,
  onRefreshNow,
  showAppIcon = true,
  digestSettings,
  onUpdateDigestSettings,
  onSendDigestNow,
  mutedKeywords = [],
  onUpdateMutedKeywords,
  groupDuplicates = true,
  onToggleGroupDuplicates,
}: NotificationsViewProps) {
  const [tagInput, setTagInput] = useState('');
  const [tagFeedback, setTagFeedback] = useState<string | null>(null);
  const [muteInput, setMuteInput] = useState('');
  const [digestTestNotice, setDigestTestNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [permState, setPermState] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >(() => getNotificationPermissionState());

  useEffect(() => {
    const syncPerm = () => setPermState(getNotificationPermissionState());
    window.addEventListener('focus', syncPerm);
    document.addEventListener('visibilitychange', syncPerm);
    return () => {
      window.removeEventListener('focus', syncPerm);
      document.removeEventListener('visibilitychange', syncPerm);
    };
  }, []);

  const unreadCount = useMemo(
    () => history.filter((item) => !item.read).length,
    [history]
  );

  const suggestions = useMemo(() => {
    const lowerTags = new Set(settings.tags.map((t) => t.toLowerCase()));
    const pool = [...availableCategories, ...SUGGESTED_NOTIFICATION_TAGS];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of pool) {
      const clean = normalizeTagLabel(raw);
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (lowerTags.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      out.push(clean);
      if (out.length >= 10) break;
    }
    return out;
  }, [availableCategories, settings.tags]);

  const addTag = (raw: string) => {
    const clean = normalizeTagLabel(raw);
    if (!clean) return;
    if (settings.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTagFeedback(`Il tag «${clean}» è già attivo.`);
      return;
    }
    if (settings.tags.length >= 30) {
      setTagFeedback('Puoi seguire fino a 30 tag contemporaneamente.');
      return;
    }
    onUpdateSettings({
      ...settings,
      enabled: true,
      tags: [...settings.tags, clean],
    });
    setTagInput('');
    setTagFeedback(null);
  };

  const handleSubmitTag = (event: FormEvent) => {
    event.preventDefault();
    addTag(tagInput);
  };

  const removeTag = (target: string) => {
    onUpdateSettings({
      ...settings,
      tags: settings.tags.filter((t) => t !== target),
    });
  };

  const handleSetInterval = (minutes: AutoRefreshMinutes) => {
    onUpdateSettings({
      ...settings,
      autoRefreshMinutes: minutes,
    });
  };

  const backgroundEnabled = settings.backgroundEnabled !== false;
  const backgroundInterval: BackgroundIntervalMinutes =
    settings.backgroundIntervalMinutes === 15 ||
    settings.backgroundIntervalMinutes === 60
      ? settings.backgroundIntervalMinutes
      : 30;
  const backgroundWifiOnly = settings.backgroundWifiOnly === true;
  const nativeBgAvailable = hasNativeBackgroundSync();

  const handleToggleBackground = async () => {
    const nextEnabled = !backgroundEnabled;
    onUpdateSettings({
      ...settings,
      backgroundEnabled: nextEnabled,
    });
    if (nextEnabled && permState === 'default') {
      const result = await requestNotificationPermission();
      setPermState(result);
    }
  };

  const handleSetBgInterval = (minutes: BackgroundIntervalMinutes) => {
    onUpdateSettings({
      ...settings,
      backgroundIntervalMinutes: minutes,
    });
  };

  const handleToggleWifiOnly = () => {
    onUpdateSettings({
      ...settings,
      backgroundWifiOnly: !backgroundWifiOnly,
    });
  };

  const handleToggleEnabled = async () => {
    const nextEnabled = !settings.enabled;
    onUpdateSettings({
      ...settings,
      enabled: nextEnabled,
    });
    if (nextEnabled && permState === 'default') {
      const result = await requestNotificationPermission();
      setPermState(result);
    }
  };

  const handleRequestPermission = async () => {
    const result = await requestNotificationPermission();
    setPermState(result);
  };

  const historyCard = (
    <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
          Avvisi recenti
          {unreadCount > 0 && (
            <span className="ml-2 font-mono text-xs font-semibold text-pal-royal dark:text-pal-lilac">
              ({unreadCount} {unreadCount === 1 ? 'nuovo' : 'nuovi'})
            </span>
          )}
        </h2>

        {history.length > 0 && (
          <div className="flex items-center gap-3">
            {unreadCount > 0 && !confirmClear && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:underline"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Segna letti</span>
              </button>
            )}
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold transition-colors"
                >
                  Conferma
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-medium text-pal-muted dark:text-pal-lilac"
                >
                  Annulla
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Svuota</span>
              </button>
            )}
          </div>
        )}
      </div>

      {history.length > 0 ? (
        <div className="divide-y divide-pal-lilac/50 dark:divide-pal-amethyst/20">
          {history.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenNotification(item)}
              className="w-full py-3 text-left flex items-start gap-3 hover:opacity-85 transition-opacity"
            >
              <span
                aria-hidden="true"
                className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                  item.read
                    ? 'bg-pal-lilac/60 dark:bg-pal-amethyst/30'
                    : 'bg-pal-royal dark:bg-pal-lilac'
                }`}
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-[11px] font-semibold text-pal-royal dark:text-pal-lilac truncate">
                  {item.matchedTags.map((t) => `#${t}`).join(' · ')}
                  <span className="font-normal text-pal-muted dark:text-pal-lilac">
                    {' '}
                    · {item.sourceName} · {formatRelativeTimeIt(item.receivedAt)}
                  </span>
                </p>
                <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist line-clamp-2 leading-snug">
                  {item.title}
                </p>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
            {alertsOnly && settings.tags.length === 0 && (settings.telegramGlobalTags?.length ?? 0) === 0
              ? 'Non hai ancora impostato nessun tag. Aggiungili nelle opzioni per ricevere gli avvisi qui.'
              : 'Quando usciranno nuovi articoli che corrispondono ai tuoi tag, li troverai elencati anche qui.'}
          </p>
          {alertsOnly &&
            onOpenNotificationSettings &&
            settings.tags.length === 0 &&
            (settings.telegramGlobalTags?.length ?? 0) === 0 && (
              <button
                type="button"
                onClick={onOpenNotificationSettings}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Imposta tag in Opzioni</span>
              </button>
            )}
        </div>
      )}
    </div>
  );

  if (alertsOnly) {
    return (
      <section className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            {showAppIcon && (
              <img
                src={APP_ICON_URL}
                alt={APP_NAME}
                width={46}
                height={46}
                className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl shadow-xs shrink-0 select-none"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium leading-4 text-pal-muted dark:text-pal-lilac truncate">
                Notifiche dei tuoi tag seguiti
              </p>
              <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
                Avvisi
              </h1>
            </div>
          </div>
          {onOpenNotificationSettings && (
            <button
              type="button"
              onClick={onOpenNotificationSettings}
              aria-label="Gestisci tag e notifiche in Opzioni"
              title="Gestisci tag e notifiche"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-pal-royal/40 shrink-0 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Imposta</span>
            </button>
          )}
        </div>

        {historyCard}
      </section>
    );
  }

  return (
    <section className="max-w-2xl md:max-w-3xl mx-auto space-y-5">
      <div className="space-y-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna alle opzioni</span>
          </button>
        )}

        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
            Notifiche e aggiornamento
          </h1>
          <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
            Frequenza di aggiornamento e avvisi per gli argomenti che segui.
          </p>
        </div>
      </div>

      {/* Unified Card: Aggiornamento automatico + Controllo ad app chiusa */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  Aggiornamento automatico
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  Controlla nuovi articoli senza perdere il punto di lettura.
                  {lastUpdated ? ` Ultimo: ${formatRelativeTimeIt(lastUpdated)}.` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onRefreshNow}
              disabled={loadingFeeds}
              aria-label="Aggiorna adesso"
              title="Aggiorna adesso"
              className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-pal-amethyst/25 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-50 shrink-0 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loadingFeeds ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div
            role="radiogroup"
            aria-label="Intervallo di aggiornamento automatico"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25"
          >
            {AUTO_REFRESH_OPTIONS.map((opt) => {
              const active = settings.autoRefreshMinutes === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSetInterval(opt.id)}
                  className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                      : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
                <BatteryCharging className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  Controllo ad app chiusa
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  Avvisi anche sul Galaxy Watch 7, ottimizzati per la batteria (salta le fonti invariate e rispetta il risparmio energetico).
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={backgroundEnabled}
              aria-label="Attiva notifiche in background"
              onClick={() => void handleToggleBackground()}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors mt-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                backgroundEnabled
                  ? 'bg-pal-royal dark:bg-pal-amethyst'
                  : 'bg-pal-lilac/70 dark:bg-pal-deep'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                  backgroundEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {backgroundEnabled && (
            <div className="space-y-3">
              <div
                role="radiogroup"
                aria-label="Frequenza controlli in background"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25"
              >
                {BACKGROUND_INTERVAL_OPTIONS.map((opt) => {
                  const active = backgroundInterval === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleSetBgInterval(opt.id)}
                      className={`min-h-[42px] px-2 rounded-lg flex flex-col items-center justify-center transition-colors ${
                        active
                          ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                          : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                      }`}
                    >
                      <span className="text-xs font-semibold leading-tight">{opt.label}</span>
                      <span
                        className={`text-[10px] leading-tight mt-0.5 ${
                          active ? 'opacity-90' : 'text-pal-subtle dark:text-pal-lilac/75'
                        }`}
                      >
                        {opt.hint}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Wifi className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-pal-deep dark:text-pal-mist">
                      Solo sotto Wi-Fi
                    </p>
                    <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                      Riduce consumo dati e batteria fuori casa.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={backgroundWifiOnly}
                  aria-label="Controlla in background solo sotto Wi-Fi"
                  onClick={handleToggleWifiOnly}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                    backgroundWifiOnly
                      ? 'bg-pal-royal dark:bg-pal-amethyst'
                      : 'bg-pal-lilac/70 dark:bg-pal-deep'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                      backgroundWifiOnly ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <p className="text-[11px] leading-relaxed text-pal-muted dark:text-pal-lilac">
                Prezzi Amazon controllati al massimo ogni 3 ore in background.
              </p>

              {nativeBgAvailable && (
                <button
                  type="button"
                  onClick={() => openNativeBatterySettings()}
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-pal-amethyst/25 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/45 transition-colors flex items-center justify-center gap-2"
                >
                  <BatteryCharging className="w-4 h-4 shrink-0" />
                  <span>Impostazioni batteria Android</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Topic Tags & Notification Toggle */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-3.5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              {settings.enabled ? (
                <Bell className="w-4 h-4" />
              ) : (
                <BellOff className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Notifiche per tag
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Ricevi un avviso appena esce un articolo con le tue parole chiave.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            aria-label="Attiva notifiche per tag"
            onClick={() => void handleToggleEnabled()}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors mt-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
              settings.enabled
                ? 'bg-pal-royal dark:bg-pal-amethyst'
                : 'bg-pal-lilac/70 dark:bg-pal-deep'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                settings.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Permission banner for Android / Browser system notifications */}
        {settings.enabled && permState !== 'granted' && permState !== 'unsupported' && (
          <div className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/80 dark:border-pal-amethyst/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
              {permState === 'denied'
                ? 'Le notifiche di sistema sono bloccate. Riceverai comunque gli avvisi dentro l’app, oppure abilitale dalle impostazioni del dispositivo.'
                : 'Attiva il permesso del dispositivo per ricevere le notifiche anche nella barra di stato.'}
            </p>
            {permState === 'default' && (
              <button
                type="button"
                onClick={() => void handleRequestPermission()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Abilita avvisi</span>
              </button>
            )}
          </div>
        )}

        {/* Add Tag Form */}
        <form onSubmit={handleSubmitTag} className="flex gap-2">
          <input
            type="text"
            value={tagInput}
            onChange={(e) => {
              setTagInput(e.target.value);
              if (tagFeedback) setTagFeedback(null);
            }}
            placeholder="Es. Formula 1, AI, Cinema, Apple…"
            maxLength={36}
            aria-label="Nuovo tag per le notifiche"
            className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-2 focus:outline-pal-royal dark:focus:outline-pal-lilac"
          />
          <button
            type="submit"
            disabled={!tagInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold disabled:opacity-50 shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Aggiungi</span>
          </button>
        </form>

        {tagFeedback && (
          <p className="text-xs text-pal-royal dark:text-pal-lilac">{tagFeedback}</p>
        )}

        {/* Active Tags */}
        {settings.tags.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac">
                Tag seguiti ({settings.tags.length})
              </p>
              {!settings.enabled && (
                <span className="text-[11px] font-medium text-pal-royal dark:text-pal-lilac">
                  In pausa
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {settings.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/22 border border-pal-royal/30 dark:border-pal-lilac/30 text-xs font-semibold text-pal-deep dark:text-pal-mist"
                >
                  <span>#{tag}</span>
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    aria-label={`Rimuovi tag ${tag}`}
                    className="inline-flex items-center justify-center h-6 w-6 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-royal/20 dark:hover:bg-pal-lilac/25 hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
            Nessun tag aggiunto ancora. Scegline uno qui sotto o scrivi il tuo argomento preferito.
          </p>
        )}

        {/* Quick Suggested Tags */}
        {suggestions.length > 0 && (
          <div className="pt-2 border-t border-pal-lilac/50 dark:border-pal-amethyst/20 space-y-2">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
              Suggerimenti rapidi
            </p>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => addTag(tag)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/75 dark:border-pal-amethyst/25 text-xs font-medium text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/45 transition-colors"
                >
                  <Plus className="w-3 h-3 text-pal-royal dark:text-pal-lilac" />
                  <span>{tag}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Unified Card: Digest giornaliero + Filtri di esclusione e duplicati */}
      {(onUpdateDigestSettings || onUpdateMutedKeywords || onToggleGroupDuplicates) && (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
          {digestSettings && onUpdateDigestSettings && (
            <div className="p-4 sm:p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
                    <Newspaper className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                      Digest giornaliero
                    </h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                      Un unico riepilogo al giorno alle{' '}
                      <span className="font-mono tabular-nums font-semibold">
                        {formatDigestTime(digestSettings.hour, digestSettings.minute)}
                      </span>{' '}
                      con le notizie non lette delle ultime 24 ore.
                      {hasNativeBackgroundDigest() && (backgroundEnabled ? ' Anche in background, quando Android consente il controllo.' : ' Attiva i controlli in background per riceverlo a app chiusa.')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={digestSettings.enabled}
                  aria-label="Attiva digest giornaliero"
                  onClick={async () => {
                    const nextEnabled = !digestSettings.enabled;
                    onUpdateDigestSettings({ ...digestSettings, enabled: nextEnabled });
                    if (nextEnabled && permState === 'default') {
                      const result = await requestNotificationPermission();
                      setPermState(result);
                    }
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors mt-1 ${
                    digestSettings.enabled
                      ? 'bg-pal-royal dark:bg-pal-amethyst'
                      : 'bg-pal-lilac/70 dark:bg-pal-deep'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                      digestSettings.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-pal-muted dark:text-pal-lilac">
                  <span>Orario</span>
                  <input
                    type="time"
                    value={formatDigestTime(digestSettings.hour, digestSettings.minute)}
                    onChange={(e) => {
                      const [hStr, mStr] = e.target.value.split(':');
                      const hour = Number(hStr);
                      const minute = Number(mStr);
                      if (Number.isFinite(hour) && Number.isFinite(minute)) {
                        onUpdateDigestSettings({ ...digestSettings, hour, minute });
                      }
                    }}
                    className="h-9 px-2.5 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 font-mono text-xs text-pal-deep dark:text-pal-mist"
                  />
                </label>

                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25">
                  {([5, 8, 10] as const).map((count) => {
                    const active = digestSettings.maxItems === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => onUpdateDigestSettings({ ...digestSettings, maxItems: count })}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg'
                            : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                        }`}
                      >
                        {count}
                      </button>
                    );
                  })}
                </div>

                {onSendDigestNow && (
                  <button
                    type="button"
                    onClick={() => {
                      const sent = onSendDigestNow();
                      setDigestTestNotice(sent ? 'Anteprima riepilogo inviata.' : 'Nessuna notizia recente non letta o notifiche non consentite.');
                      setTimeout(() => setDigestTestNotice(null), 2500);
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/30 transition-colors"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>Prova ora</span>
                  </button>
                )}
              </div>

              {digestTestNotice && (
                <p className="text-[11px] font-medium text-pal-royal dark:text-pal-lilac">
                  {digestTestNotice}
                </p>
              )}
            </div>
          )}

          {onToggleGroupDuplicates && (
            <div className="p-4 sm:p-5 flex items-start justify-between gap-4">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                    Raggruppa notizie duplicate
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                    Unisce la stessa notizia pubblicata da più siti mostrando il badge delle altre fonti.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={groupDuplicates}
                aria-label="Raggruppa notizie duplicate"
                onClick={() => onToggleGroupDuplicates(!groupDuplicates)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors mt-1 ${
                  groupDuplicates
                    ? 'bg-pal-royal dark:bg-pal-amethyst'
                    : 'bg-pal-lilac/70 dark:bg-pal-deep'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                    groupDuplicates ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}

          {onUpdateMutedKeywords && (
            <div className="p-4 sm:p-5 space-y-3.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
                  <FilterX className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                    Filtri di esclusione
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                    Nascondi dal feed gli articoli che contengono queste parole nel titolo o anteprima.
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = normalizeFilterKeyword(muteInput);
                  if (!clean) return;
                  if (mutedKeywords.some((k) => k.toLowerCase() === clean.toLowerCase())) {
                    setMuteInput('');
                    return;
                  }
                  onUpdateMutedKeywords([...mutedKeywords, clean].slice(0, 60));
                  setMuteInput('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={muteInput}
                  onChange={(e) => setMuteInput(e.target.value)}
                  placeholder="Es. oroscopo, spoiler, promo…"
                  maxLength={48}
                  aria-label="Parola chiave da nascondere"
                  className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-2 focus:outline-pal-royal dark:focus:outline-pal-lilac"
                />
                <button
                  type="submit"
                  disabled={!muteInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold disabled:opacity-50 shrink-0 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nascondi</span>
                </button>
              </form>

              {mutedKeywords.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {mutedKeywords.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist"
                    >
                      <span>{kw}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMutedKeywords(mutedKeywords.filter((item) => item !== kw))
                        }
                        aria-label={`Rimuovi filtro ${kw}`}
                        className="inline-flex items-center justify-center h-5 w-5 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-royal/20 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                  Nessuna parola esclusa: vedi tutti gli articoli delle tue fonti.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {historyCard}
    </section>
  );
}
