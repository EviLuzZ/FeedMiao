import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BatteryCharging,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Leaf,
  RefreshCw,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  BACKGROUND_INTERVAL_OPTIONS,
  getNotificationPermissionState,
  requestNotificationPermission,
  type BackgroundIntervalMinutes,
  type NotificationSettings,
} from '../lib/notifications';
import {
  IMAGE_LOADING_OPTIONS,
  POWER_PROFILES,
  applyPowerProfileToNotificationSettings,
  describeStandbyBucketIt,
  detectMatchingPowerProfile,
  formatItalianDateTime,
  loadPerformancePrefs,
  openAndroidAppDetailsSettings,
  openAndroidBatterySettings,
  readPowerDiagnostics,
  savePerformancePrefs,
  shouldAutoLoadImages,
  type ImageLoadingMode,
  type PerformancePreferences,
  type PowerDiagnostics,
  type PowerProfileId,
} from '../lib/performancePrefs';
import { formatRelativeTimeIt } from '../types/feed';

interface PerformanceBatteryViewProps {
  notificationSettings: NotificationSettings;
  onUpdateNotificationSettings: (next: NotificationSettings) => void;
  lastFeedSuccessAt: string | null;
  onBack: () => void;
}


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

export function PerformanceBatteryView({
  notificationSettings,
  onUpdateNotificationSettings,
  lastFeedSuccessAt,
  onBack,
}: PerformanceBatteryViewProps) {
  const [prefs, setPrefs] = useState<PerformancePreferences>(() => loadPerformancePrefs());
  const [diagnostics, setDiagnostics] = useState<PowerDiagnostics>(() => readPowerDiagnostics());
  const refreshDiagnostics = useCallback(() => {
    setDiagnostics(readPowerDiagnostics());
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
  const lastBgBestMs = diagnostics.lastBgRunMs || diagnostics.lastBgSuccessMs;
  const hasPowerWarning =
    diagnostics.isAndroidNative &&
    (diagnostics.backgroundRestricted === true ||
      diagnostics.ignoringBatteryOptimizations === false ||
      diagnostics.powerSaveMode === true ||
      standbyInfo.severity !== 'ok' ||
      diagnostics.notificationsAllowed === false);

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

        {/* APP CHIUSA */}
        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Attività in background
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

            {bgEnabled && <div className="p-3 space-y-2">
              <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac">Frequenza in background</p>
              <div role="group" aria-label="Frequenza in background" className="grid grid-cols-3 gap-1 p-1 bg-pal-mist dark:bg-pal-dark-bg rounded-xl">
                {BACKGROUND_INTERVAL_OPTIONS.map(opt => <button key={opt.id} type="button" aria-pressed={bgIntervalMin === opt.id} onClick={() => onUpdateNotificationSettings({...notificationSettings, backgroundIntervalMinutes: opt.id})} className={`min-h-[42px] rounded-lg text-xs font-semibold ${bgIntervalMin === opt.id ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg' : 'text-pal-muted dark:text-pal-lilac'}`}>{opt.label}</button>)}
              </div>
            </div>}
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
            <div className="px-4 py-3 min-h-[50px] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">Rispetta il risparmio energetico</p>
                <p className="text-xs text-pal-muted dark:text-pal-lilac">Se disattivato, i controlli possono continuare quando Android lo consente.</p>
              </div>
              <ToggleSwitch checked={notificationSettings.respectBatterySaver !== false}
                label="Rispetta il risparmio energetico"
                onToggle={() => onUpdateNotificationSettings({...notificationSettings, respectBatterySaver: notificationSettings.respectBatterySaver === false})}/>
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
          <p className="text-xs text-pal-muted dark:text-pal-lilac/80">Il profilo modifica anche la frequenza delle notizie e il caricamento delle immagini.</p>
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
              tone={diagnostics.lastBgStatus==='ok'?'ok':diagnostics.lastBgStatus==='error'?'bad':diagnostics.lastBgStatus==='partial'?'warn':'neutral'}
              hint={
                diagnostics.isAndroidNative
                  ? diagnostics.lastBgStatus === 'skipped_battery_saver'
                    ? 'Ultimo ciclo saltato per Risparmio energetico attivo.'
                    : diagnostics.lastBgStatus === 'skipped_network'
                      ? 'Ultimo ciclo rimandato in attesa di Wi-Fi.'
                      : diagnostics.lastBgStatus === 'skipped_notifications'
                        ? 'Ultimo ciclo saltato perché le notifiche sono bloccate.'
                        : diagnostics.lastBgStatus==='error'?'Ultimo ciclo non riuscito.'
                          : diagnostics.lastBgStatus==='partial'?'Ultimo ciclo completato in parte.'
                          : diagnostics.lastBgStatus==='interrupted'?'Ultimo ciclo interrotto.'
                          : diagnostics.lastBgStatus==='running'?'Controllo in corso.'
                          : diagnostics.lastBgStatus==='no_work'?'Nessun controllo necessario.'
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

    </section>
  );
}
