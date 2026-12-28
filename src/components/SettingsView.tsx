import { type ReactNode, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  BatteryCharging,
  Bell,
  Check,
  ChevronRight,
  Circle,
  Database,
  Info,
  LayoutGrid,
  Moon,
  Palette,
  Rss,
  Search,
  Smartphone,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CloudSyncStatus } from '../hooks/useCloudSync';
import type { ReadingSession } from '../hooks/useReadingStats';
import {
  COLOR_PALETTE_OPTIONS,
  FONT_PRESET_OPTIONS,
  TEXT_SIZE_OPTIONS,
  type Article,
  type ColorPalette,
  type FeedSource,
  type FontPreset,
  type TextSize,
  type ThemeMode,
} from '../types/feed';
import { APP_NAME, IS_MIGRATION_PREVIEW } from '../lib/appInfo';
import {
  checkGitHubUpdate,
  getCachedUpdateCheck,
  getEffectiveInstalledVersion,
  getSavedGitHubRepo,
  shouldAutoCheckUpdates,
  type UpdateCheckResult,
} from '../lib/appUpdater';
import { useBackHandler } from '../lib/backNavigation';
import { readErrorLogs, subscribeErrorStore } from '../lib/errorLogger';
import type {
  NotificationSettings,
  TagNotificationItem,
} from '../lib/notifications';
import type { DigestSettings } from '../lib/readerTools';
import {
  saveAmoledEnabled,
  searchSettingsCatalog,
  useAmoledEnabled,
  type AccountSubSection,
  type NotificationSubSection,
  type SettingsSubViewId,
} from '../lib/settingsPrefs';
import type { NavVisibility } from '../lib/statusFormatting';
import type { TtsRate, TtsVoiceId } from '../lib/tts';
import { AppUpdateView } from './AppUpdateView';
import { BugReportView } from './BugReportView';
import { CloudSyncView } from './CloudSyncView';
import { AppIcon } from './FeedMiaoLogo';
import { NotificationsView } from './NotificationsView';
import { PerformanceBatteryView } from './PerformanceBatteryView';
import { DiagnosticsView } from './DiagnosticsView';
import type { RefreshPlatform } from '../lib/diagnosticCounters';
import { SettingsBackupSection } from './SettingsBackupSection';
import { SettingsPrivacySection } from './SettingsPrivacySection';
import { SettingsAboutView } from './SettingsAboutView';
import { SettingsDataPrivacyView } from './SettingsDataPrivacyView';
import { SettingsReadingView } from './SettingsReadingView';
import { GestureSettingsView } from './GestureSettingsView';
import type { GesturePreferences } from '../lib/articleGestures';
import { FeedPreferencesView } from './FeedPreferencesView';
import { SettingsWidgetView } from './SettingsWidgetView';

interface SettingsViewProps {
  sessions: ReadingSession[];
  trackingEnabled: boolean;
  onToggleTracking: (enabled: boolean) => void;
  onClearStats: () => void;
  feeds: FeedSource[];
  articles: Article[];
  loadingFeeds: boolean;
  onRefreshFeeds: () => void;
  theme: ThemeMode;
  onSetTheme: (theme: ThemeMode) => void;
  colorPalette: ColorPalette;
  onSetColorPalette: (palette: ColorPalette) => void;
  textSize: TextSize;
  onSetTextSize: (size: TextSize) => void;
  fontPreset: FontPreset;
  onSetFontPreset: (font: FontPreset) => void;
  navVisibility?: NavVisibility;
  onUpdateNavVisibility?: (next: NavVisibility) => void;
  ttsVoice: TtsVoiceId;
  onSetTtsVoice: (voice: TtsVoiceId) => void;
  ttsDeviceVoiceUri: string;
  onSetTtsDeviceVoiceUri: (uri: string) => void;
  ttsRate: TtsRate;
  onSetTtsRate: (rate: TtsRate) => void;
  notificationSettings: NotificationSettings;
  onUpdateNotificationSettings: (next: NotificationSettings) => void;
  notificationHistory: TagNotificationItem[];
  onMarkAllNotificationsRead: () => void;
  onClearNotificationHistory: () => void;
  onOpenNotificationItem: (item: TagNotificationItem) => void;
  availableCategories: string[];
  lastUpdated: string | null;
  diagnosticSourceCounts: Record<RefreshPlatform,number>;
  onExportBackup: () => { ok: boolean; message: string };
  onImportBackupText: (rawText: string) => { ok: boolean; message: string };
  onClearArchive: () => void;
  savedCount?: number;
  readKeySet?: ReadonlySet<string>;
  savedKeySet?: ReadonlySet<string>;
  resolvedTheme?: 'light' | 'dark';
  onAfterClearCache?: () => void;
  digestSettings?: DigestSettings;
  onUpdateDigestSettings?: (next: DigestSettings) => void;
  onSendDigestNow?: () => boolean;
  mutedKeywords?: string[];
  onUpdateMutedKeywords?: (next: string[]) => void;
  groupDuplicates?: boolean;
  onToggleGroupDuplicates?: (enabled: boolean) => void;
  onOpenSources: (tab: 'rss' | 'telegram' | 'youtube' | 'amazon') => void;
  onOpenReadingStats: () => void;
  gesturePreferences: GesturePreferences;
  onUpdateGesturePreferences: (next: GesturePreferences) => void;
  onOpenGestureTutorial: () => void;
  initialSubView?: 'main' | 'notifications' | 'cloud';
  navigationNonce?: number;
  cloudSync?: {
    authReady: boolean;
    user: User | null;
    emailVerified: boolean;
    status: CloudSyncStatus;
    errorMessage: string | null;
    infoMessage: string | null;
    lastSyncedAt: string | null;
    autoSyncEnabled: boolean;
    onToggleAutoSync: (enabled: boolean) => void;
    onSignInGoogle: () => void;
    onSignInEmail: (email: string, password: string) => Promise<boolean>;
    onRegisterEmail: (email: string, password: string) => Promise<boolean>;
    onResendVerification: () => void;
    onCheckEmailVerified: () => void;
    onSendPasswordReset: (email: string) => Promise<boolean>;
    onSignOut: () => void;
    onSyncNow: () => void;
    onDeleteAccount: (options?: { password?: string }) => Promise<boolean>;
    counts: {
      feeds: number;
      saved: number;
      telegram: number;
      amazon: number;
      tags: number;
    };
  };
  showAppIcon?: boolean;
}

function MinimalSubHeader({
  title,
  backLabel = 'Torna alle opzioni',
  onBack,
}: {
  title: string;
  backLabel?: string;
  onBack: () => void;
}) {
  return (
    <header className="flex items-center gap-1.5 min-w-0">
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
        className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] -ml-2.5 rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
      >
        <ArrowLeft className="w-5 h-5" strokeWidth={2} />
      </button>
      <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
        {title}
      </h1>
    </header>
  );
}

function SettingsMenuRow({
  icon,
  title,
  rightText,
  showDot = false,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  rightText?: string;
  showDot?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <span className="text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0">
          {icon}
        </span>
        <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist leading-snug truncate">
          {title}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {showDot && (
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-pal-royal dark:bg-pal-amethyst"
          />
        )}
        {rightText && (
          <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
            {rightText}
          </span>
        )}
        <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
      </div>
    </button>
  );
}

export function SettingsView({
  sessions,
  trackingEnabled,
  onToggleTracking,
  onClearStats,
  feeds,
  articles,
  loadingFeeds,
  onRefreshFeeds,
  theme,
  onSetTheme,
  colorPalette,
  onSetColorPalette,
  textSize,
  onSetTextSize,
  fontPreset,
  onSetFontPreset,
  navVisibility,
  onUpdateNavVisibility,
  ttsVoice,
  ttsDeviceVoiceUri,
  onSetTtsDeviceVoiceUri,
  ttsRate,
  onSetTtsRate,
  notificationSettings,
  onUpdateNotificationSettings,
  notificationHistory,
  onMarkAllNotificationsRead,
  onClearNotificationHistory,
  onOpenNotificationItem,
  availableCategories,
  lastUpdated,
  diagnosticSourceCounts,
  onExportBackup,
  onImportBackupText,
  onClearArchive,
  savedCount = 0,
  readKeySet,
  savedKeySet,
  resolvedTheme = 'light',
  onAfterClearCache,
  digestSettings,
  onUpdateDigestSettings,
  onSendDigestNow,
  mutedKeywords,
  onUpdateMutedKeywords,
  groupDuplicates,
  onToggleGroupDuplicates,
  onOpenSources,
  onOpenReadingStats,
  gesturePreferences, onUpdateGesturePreferences, onOpenGestureTutorial,
  initialSubView = 'main',
  navigationNonce = 0,
  cloudSync,
  showAppIcon = true,
}: SettingsViewProps) {
  const [subView, setSubView] = useState<SettingsSubViewId>(initialSubView);
  const [returnTarget, setReturnTarget] = useState<SettingsSubViewId>('main');
  const [accountInitialSection, setAccountInitialSection] = useState<AccountSubSection>('menu');
  const [notificationInitialSection, setNotificationInitialSection] =
    useState<NotificationSubSection>('menu');
  const [searchQuery, setSearchQuery] = useState('');
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const amoledEnabled = useAmoledEnabled();

  const [recordedErrorCount, setRecordedErrorCount] = useState<number>(
    () => readErrorLogs().length
  );
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckResult | null>(() => {
    const repo = getSavedGitHubRepo();
    return repo ? getCachedUpdateCheck(repo) : null;
  });

  const installedVersion = getEffectiveInstalledVersion();
  const savedGitHubRepo = getSavedGitHubRepo();

  const navigateTo = (
    next: SettingsSubViewId,
    parent: SettingsSubViewId = 'main',
    options?: {
      accountSection?: AccountSubSection;
      notificationSection?: NotificationSubSection;
      anchorId?: string;
    }
  ) => {
    setAccountInitialSection(options?.accountSection ?? 'menu');
    setNotificationInitialSection(options?.notificationSection ?? 'menu');
    setAnchorId(options?.anchorId ?? null);
    setReturnTarget(parent);
    setSubView(next);
  };

  const handleBackFromChild = () => {
    if (subView === 'gestures') {
      setAnchorId(null);
      setReturnTarget('main');
      setSubView('reading');
      return;
    }
    if (
      subView === 'updates' ||
      subView === 'bugReport' || subView === 'diagnostics'
    ) {
      setSubView(returnTarget);
      setReturnTarget('main');
      return;
    }
    setReturnTarget('main');
    setSubView('main');
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (!anchorId || subView === 'main') return;
    const frame = requestAnimationFrame(() => document.getElementById(anchorId)?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [subView, anchorId]);

  useEffect(() => {
    if (navigationNonce > 0) {
      setAnchorId(null);
      setAccountInitialSection('menu');
      setNotificationInitialSection('menu');
      setReturnTarget('main');
      setSubView(initialSubView);
    }
  }, [navigationNonce, initialSubView]);

  useBackHandler(subView !== 'main', 60, () => {
    handleBackFromChild();
    return true;
  });

  useEffect(() => {
    return subscribeErrorStore(() => {
      setRecordedErrorCount(readErrorLogs().length);
    });
  }, []);

  useEffect(() => {
    if (!savedGitHubRepo || !shouldAutoCheckUpdates(savedGitHubRepo)) return;
    const controller = new AbortController();
    void checkGitHubUpdate(savedGitHubRepo, controller.signal)
      .then((res) => setUpdateCheck(res))
      .catch(() => {
        // Silent background check
      });
    return () => controller.abort();
  }, [savedGitHubRepo]);

  const currentSizeOption =
    TEXT_SIZE_OPTIONS.find((opt) => opt.id === textSize) ?? TEXT_SIZE_OPTIONS[1];
  const currentFontOption =
    FONT_PRESET_OPTIONS.find((opt) => opt.id === fontPreset) ?? FONT_PRESET_OPTIONS[0];
  const currentPaletteOption =
    COLOR_PALETTE_OPTIONS.find((opt) => opt.id === colorPalette) ??
    COLOR_PALETTE_OPTIONS[0];

  const themeLabel =
    theme === 'dark'
      ? amoledEnabled
        ? 'AMOLED'
        : 'Scuro'
      : theme === 'auto'
        ? amoledEnabled
          ? 'Auto · AMOLED'
          : 'Automatico'
        : 'Chiaro';

  const searchResults = useMemo(() => searchSettingsCatalog(searchQuery), [searchQuery]);

  /* -------------------------------------------------------------------------- */
  /* SUBVIEWS                                                                   */
  /* -------------------------------------------------------------------------- */

  if (subView === 'cloud') {
    const backupSection = <SettingsBackupSection feeds={feeds} onExportBackup={onExportBackup} onImportBackupText={onImportBackupText}/>;
    if (!cloudSync) return <section className="max-w-2xl mx-auto space-y-5 pb-6">
      <MinimalSubHeader title="Account e dati" onBack={()=>setSubView('main')}/>
      {backupSection}
    </section>;
    return (
      <CloudSyncView
        onBack={() => setSubView('main')}
        initialSection={accountInitialSection}
        backupSection={backupSection}
        authReady={cloudSync.authReady}
        user={cloudSync.user}
        emailVerified={cloudSync.emailVerified}
        status={cloudSync.status}
        errorMessage={cloudSync.errorMessage}
        infoMessage={cloudSync.infoMessage}
        lastSyncedAt={cloudSync.lastSyncedAt}
        autoSyncEnabled={cloudSync.autoSyncEnabled}
        onToggleAutoSync={cloudSync.onToggleAutoSync}
        onSignInGoogle={cloudSync.onSignInGoogle}
        onSignInEmail={cloudSync.onSignInEmail}
        onRegisterEmail={cloudSync.onRegisterEmail}
        onResendVerification={cloudSync.onResendVerification}
        onCheckEmailVerified={cloudSync.onCheckEmailVerified}
        onSendPasswordReset={cloudSync.onSendPasswordReset}
        onSignOut={cloudSync.onSignOut}
        onSyncNow={cloudSync.onSyncNow}
        onDeleteAccount={cloudSync.onDeleteAccount}
        counts={cloudSync.counts}
      />
    );
  }

  const appearanceReadingHeader = (
    <>
      <MinimalSubHeader title="Aspetto e lettura" onBack={() => setSubView('main')} />
      <div role="group" aria-label="Aspetto e lettura" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-pal-lilac/30 dark:bg-pal-dark-card">
        {(['appearance', 'reading'] as const).map(tab => (
          <button key={tab} type="button" aria-pressed={subView === tab} onClick={() => navigateTo(tab)}
            className={`min-h-[40px] rounded-lg text-sm font-semibold ${subView === tab ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg' : 'text-pal-muted dark:text-pal-lilac'}`}>
            {tab === 'appearance' ? 'Aspetto' : 'Lettura'}
          </button>
        ))}
      </div>
    </>
  );

  if (subView === 'appearance') {
    type VisualThemeId = 'light' | 'dark' | 'amoled' | 'auto';
    const activeVisualTheme: VisualThemeId =
      theme === 'dark' ? (amoledEnabled ? 'amoled' : 'dark') : theme;

    const themeChoices: Array<{
      id: VisualThemeId;
      label: string;
      icon: typeof Sun;
    }> = [
      { id: 'light', label: 'Chiaro', icon: Sun },
      { id: 'dark', label: 'Scuro', icon: Moon },
      { id: 'amoled', label: 'AMOLED', icon: Circle },
      { id: 'auto', label: 'Auto', icon: Smartphone },
    ];

    const handleSelectVisualTheme = (choice: VisualThemeId) => {
      if (choice === 'amoled') {
        saveAmoledEnabled(true);
        onSetTheme('dark');
        return;
      }
      if (choice === 'light' || choice === 'dark') {
        saveAmoledEnabled(false);
        onSetTheme(choice);
        return;
      }
      onSetTheme('auto');
    };

    return (
      <section className="max-w-2xl mx-auto space-y-5 pb-6">
        {appearanceReadingHeader}

        {/* ANTEPRIMA */}
        <div className="space-y-1.5">
          <div className="px-1 flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Anteprima
            </h2>
            <span className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac/80 truncate">
              {themeLabel} · {currentPaletteOption.name}
            </span>
          </div>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-3.5">
            <div className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/60 dark:border-white/[0.09] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AppIcon width={20} height={20} className="h-5 w-5 shrink-0 select-none" />
                  <span className="font-editorial text-sm font-bold text-pal-deep dark:text-pal-mist truncate">
                    {APP_NAME}
                  </span>
                </div>
                <span className="text-[11px] font-medium text-pal-royal dark:text-pal-amethyst">
                  {themeLabel}
                </span>
              </div>

              <div className="rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-3 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[10.5px] font-semibold text-pal-royal dark:text-pal-amethyst truncate">
                    Tecnologia · 12 min fa
                  </p>
                  <p className="font-editorial text-xs sm:text-[13px] font-semibold text-pal-deep dark:text-pal-mist line-clamp-1">
                    Le notizie che scegli, con il tuo stile di lettura
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className="h-9 w-12 rounded-lg shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${currentPaletteOption.swatches[1]}, ${currentPaletteOption.swatches[2]})`,
                  }}
                />
              </div>

              <div className="flex items-center justify-between px-2 pt-0.5 text-[10px] font-semibold text-pal-muted dark:text-pal-lilac/80">
                <span className="text-pal-royal dark:text-pal-amethyst">Oggi</span>
                <span>Feed</span>
                <span>Fonti</span>
                <span>Salvati</span>
                <span>Avvisi</span>
              </div>
            </div>
          </div>
        </div>

        {/* TEMA */}
        <div className="space-y-1.5">
          <h2 id="appearance-theme" className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Tema
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
            <div className="p-3.5">
              <div
                role="radiogroup"
                aria-label="Tema dell'interfaccia"
                className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08]"
              >
                {themeChoices.map((opt) => {
                  const active = activeVisualTheme === opt.id;
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleSelectVisualTheme(opt.id)}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                          : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${opt.id === 'amoled' ? 'fill-current' : ''}`}
                      />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {theme === 'auto' && (
              <div className="px-4 py-3 min-h-[56px] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist leading-snug">
                    Nero AMOLED in tema scuro
                  </p>
                  <p className="text-[12px] text-pal-muted dark:text-pal-lilac/80">
                    Si attiva quando il sistema usa la modalità scura.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={amoledEnabled}
                  aria-label="Usa nero AMOLED in modalità scura automatica"
                  onClick={() => saveAmoledEnabled(!amoledEnabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
                    amoledEnabled
                      ? 'bg-pal-royal dark:bg-pal-amethyst'
                      : 'bg-pal-lilac/80 dark:bg-white/[0.18]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg shadow-xs transition-transform ${
                      amoledEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            )}
          </div>
          <p className="px-1 pt-0.5 text-[12px] text-pal-muted dark:text-pal-lilac/75">
            AMOLED usa nero assoluto per schermi OLED e massima autonomia.
          </p>
        </div>

        {/* PALETTE COLORI */}
        <div className="space-y-1.5">
          <div className="px-1 flex items-center justify-between gap-2">
            <h2 id="appearance-palette" className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Palette colori
            </h2>
            <span className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac/80 truncate">
              {currentPaletteOption.name} · {currentPaletteOption.subtitle}
            </span>
          </div>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-3.5">
            <div
              role="radiogroup"
              aria-label="Palette colori"
              className="grid grid-cols-2 sm:grid-cols-3 gap-2"
            >
              {COLOR_PALETTE_OPTIONS.map((opt) => {
                const active = colorPalette === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSetColorPalette(opt.id)}
                    className={`flex flex-col gap-2 p-2.5 min-h-[56px] rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-pal-royal/10 dark:bg-pal-amethyst/18 border-pal-royal dark:border-pal-amethyst'
                        : 'bg-pal-mist/55 dark:bg-pal-dark-bg/50 border-pal-lilac/60 dark:border-white/[0.08] hover:border-pal-amethyst/50'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      className="flex h-3 w-full rounded-md overflow-hidden border border-black/10 dark:border-white/10"
                    >
                      {opt.swatches.map((hex, i) => (
                        <span
                          key={i}
                          style={{ backgroundColor: hex }}
                          className="flex-1 h-full"
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-1.5 min-w-0">
                      <span className="text-xs font-semibold leading-tight text-pal-deep dark:text-pal-mist truncate">
                        {opt.name}
                      </span>
                      <span
                        className={`flex items-center justify-center h-4 w-4 rounded-full shrink-0 transition-colors ${
                          active
                            ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                            : 'border border-pal-lilac dark:border-white/25'
                        }`}
                      >
                        {active && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* BARRA DI NAVIGAZIONE */}
        {navVisibility && onUpdateNavVisibility && (
          <div className="space-y-1.5">
            <h2 id="appearance-navbar" className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Barra di navigazione
            </h2>
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
              {(
                [
                  {
                    key: 'telegram' as const,
                    label: 'Telegram',
                    desc: 'Canali pubblici e tag Telegram',
                  },
                  {
                    key: 'youtube' as const,
                    label: 'YouTube',
                    desc: 'Video dei canali YouTube seguiti',
                  },
                  {
                    key: 'amazon' as const,
                    label: 'Amazon',
                    desc: 'Monitoraggio prezzi e avvisi di ribasso',
                  },
                ] as const
              ).map((item) => {
                const enabled = navVisibility[item.key];
                return (
                  <div
                    key={item.key}
                    className="px-4 py-3 min-h-[56px] flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist leading-snug">
                        {item.label}
                      </p>
                      <p className="text-[12px] text-pal-muted dark:text-pal-lilac/80">
                        {item.desc}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`${enabled ? 'Nascondi' : 'Mostra'} ${item.label} dalla barra di navigazione`}
                      onClick={() =>
                        onUpdateNavVisibility({
                          ...navVisibility,
                          [item.key]: !enabled,
                        })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
                        enabled
                          ? 'bg-pal-royal dark:bg-pal-amethyst'
                          : 'bg-pal-lilac/80 dark:bg-white/[0.18]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg shadow-xs transition-transform ${
                          enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="px-1 pt-0.5 text-[12px] leading-relaxed text-pal-muted dark:text-pal-lilac/75">
              Feed, Avvisi e Opzioni restano sempre visibili. Nascondere una sezione non cancella i suoi dati.
            </p>
          </div>
        )}
      </section>
    );
  }

  if (subView === 'gestures') {
    return <GestureSettingsView preferences={gesturePreferences} onChange={onUpdateGesturePreferences} onOpenTutorial={onOpenGestureTutorial} onBack={handleBackFromChild}/>;
  }

  if (subView === 'reading') {
    return (
      <SettingsReadingView
        header={appearanceReadingHeader}
        onOpenGestureSettings={() => navigateTo('gestures', 'reading')}
        textSize={textSize}
        onSetTextSize={onSetTextSize}
        fontPreset={fontPreset}
        onSetFontPreset={onSetFontPreset}
        ttsVoice={ttsVoice}
        ttsDeviceVoiceUri={ttsDeviceVoiceUri}
        onSetTtsDeviceVoiceUri={onSetTtsDeviceVoiceUri}
        ttsRate={ttsRate}
        onSetTtsRate={onSetTtsRate}
      />
    );
  }

  if (subView === 'feedPreferences') {
    return <FeedPreferencesView settings={notificationSettings} onUpdateSettings={onUpdateNotificationSettings}
      loading={loadingFeeds} lastUpdated={lastUpdated} onRefresh={onRefreshFeeds}
      groupDuplicates={groupDuplicates ?? false} onToggleGroupDuplicates={onToggleGroupDuplicates}
      mutedKeywords={mutedKeywords ?? []} onUpdateMutedKeywords={onUpdateMutedKeywords} onBack={handleBackFromChild} />;
  }

  if (subView === 'notifications') {
    return (
      <NotificationsView
        onBack={handleBackFromChild}
        initialSection={notificationInitialSection}
        settings={notificationSettings}
        onUpdateSettings={onUpdateNotificationSettings}
        history={notificationHistory}
        onMarkAllRead={onMarkAllNotificationsRead}
        onClearHistory={onClearNotificationHistory}
        onOpenNotification={onOpenNotificationItem}
        availableCategories={availableCategories}
        digestSettings={digestSettings}
        onUpdateDigestSettings={onUpdateDigestSettings}
        onSendDigestNow={onSendDigestNow}
      />
    );
  }

  if (subView === 'performance') {
    return (
      <PerformanceBatteryView
        notificationSettings={notificationSettings}
        onUpdateNotificationSettings={onUpdateNotificationSettings}
        lastFeedSuccessAt={lastUpdated}
        onBack={() => setSubView('main')}
      />
    );
  }

  if (subView === 'widget') {
    const parsedLastUpdated = lastUpdated ? new Date(lastUpdated) : null;
    const validLastUpdated =
      parsedLastUpdated && !Number.isNaN(parsedLastUpdated.getTime())
        ? parsedLastUpdated
        : null;
    return (
      <SettingsWidgetView
        articles={articles}
        feeds={feeds}
        readKeySet={readKeySet}
        savedKeySet={savedKeySet}
        lastUpdated={validLastUpdated}
        resolvedAppTheme={resolvedTheme}
        amoledMode={amoledEnabled}
        onBack={() => setSubView('main')}
        header={
          <MinimalSubHeader
            title="Widget"
            onBack={() => setSubView('main')}
          />
        }
      />
    );
  }

  if (subView === 'dataPrivacy') {
    return (
      <SettingsDataPrivacyView
        feeds={feeds}
        articlesCount={articles.length}
        savedCount={savedCount}
        loadingFeeds={loadingFeeds}
        onRefreshFeeds={onRefreshFeeds}
        onClearArchive={onClearArchive}
        onAfterClearCache={onAfterClearCache}
        onBack={() => setSubView('main')}
      />
    );
  }

  if (subView === 'about') {
    return (
      <SettingsAboutView
        privacySection={<SettingsPrivacySection trackingEnabled={trackingEnabled} onToggleTracking={onToggleTracking} readingSessionsCount={sessions.length} onClearStats={onClearStats}/>}
        installedVersion={installedVersion}
        recordedErrorCount={recordedErrorCount}
        onOpenBugReport={() => navigateTo('bugReport', 'about')}
        onOpenDiagnostics={() => navigateTo('diagnostics', 'about')}
        onBack={() => setSubView('main')}
      />
    );
  }

  if (subView === 'diagnostics') {
    return <DiagnosticsView onBack={handleBackFromChild} context={{
      version:installedVersion,enabledSources:diagnosticSourceCounts,foregroundMinutes:notificationSettings.autoRefreshMinutes||0,
      backgroundEnabled:notificationSettings.backgroundEnabled!==false,lastRssSync:lastUpdated,
      cloudStatus:cloudSync?.status??'unavailable',lastCloudSync:cloudSync?.lastSyncedAt??null,recordedErrors:recordedErrorCount,
    }}/>;
  }

  if (subView === 'updates') {
    return (
      <AppUpdateView
        onBack={handleBackFromChild}
        onUpdateStatusChange={(res) => setUpdateCheck(res)}
      />
    );
  }

  if (subView === 'bugReport') {
    return (
      <BugReportView
        onBack={handleBackFromChild}
        onOpenAccount={cloudSync ? () => setSubView('cloud') : undefined}
        user={cloudSync?.user ?? null}
        emailVerified={cloudSync?.emailVerified ?? false}
        context={{
          theme: themeLabel,
          palette: currentPaletteOption.name,
          font: currentFontOption.name,
          textSize: currentSizeOption.label,
          feedCount: feeds.length,
        }}
      />
    );
  }

  /* -------------------------------------------------------------------------- */
  /* MAIN MINIMAL GROUPED SETTINGS MENU                                         */
  /* -------------------------------------------------------------------------- */

  const unreadNotifCount = notificationHistory.filter((n) => !n.read).length;
  const hasUpdateAvailable =
    updateCheck?.status === 'update-available' && Boolean(updateCheck.release);
  const hasAccountAttention = Boolean(
    cloudSync &&
      (cloudSync.status === 'error' ||
        (cloudSync.user && !cloudSync.emailVerified))
  );

  const isSearching = searchQuery.trim().length > 0;

  return (
    <section className="max-w-2xl mx-auto space-y-5 pb-6">
      {/* Header */}
      <header className="flex items-center gap-3 min-w-0 pt-0.5">
        {showAppIcon && (
          <AppIcon
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 select-none"
          />
        )}
        <h1 className="font-editorial text-[26px] sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
          Opzioni
        </h1>
      </header>

      {/* Barra di ricerca impostazioni */}
      <div className="relative">
        <Search
          className="w-[18px] h-[18px] text-pal-muted dark:text-pal-lilac/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cerca un’impostazione"
          aria-label="Cerca un’impostazione"
          className="w-full min-h-[48px] pl-10 pr-10 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/65 dark:border-white/[0.08] text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-muted/80 dark:placeholder:text-pal-lilac/65 focus:outline-none focus:border-pal-royal dark:focus:border-pal-amethyst transition-colors"
        />
        {isSearching && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Cancella ricerca"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] rounded-lg inline-flex items-center justify-center text-pal-muted hover:text-pal-deep dark:text-pal-lilac dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Risultati ricerca o menu raggruppato */}
      {isSearching ? (
        <div className="space-y-2">
          <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            {searchResults.length > 0
              ? `${searchResults.length} ${searchResults.length === 1 ? 'risultato' : 'risultati'}`
              : 'Nessun risultato'}
          </p>

          {searchResults.length > 0 ? (
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
              {searchResults.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    if (entry.target === 'sources') { onOpenSources(entry.sourceTab ?? 'rss'); return; }
                    if (entry.target === 'stats') { onOpenReadingStats(); return; }
                    navigateTo(entry.target, entry.target==='diagnostics'?'about':'main', {
                      accountSection: entry.accountSection,
                      notificationSection: entry.notificationSection,
                      anchorId: entry.anchorId,
                    });
                  }}
                  className="w-full px-4 py-3 min-h-[56px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-pal-royal dark:text-pal-amethyst">
                      {entry.categoryLabel}
                    </p>
                    <p className="text-sm font-medium text-pal-deep dark:text-pal-mist truncate">
                      {entry.title}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65 shrink-0" />
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-6 text-center space-y-1">
              <p className="text-sm font-medium text-pal-deep dark:text-pal-mist">
                Nessuna opzione trovata per «{searchQuery.trim()}»
              </p>
              <p className="text-xs text-pal-muted dark:text-pal-lilac/80">
                Prova con termini come AMOLED, font, OPML, cache, account o statistiche.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* PERSONALIZZAZIONE */}
          <div className="space-y-1.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Personalizzazione
            </h2>
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
              <SettingsMenuRow
                icon={<Palette className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Aspetto e lettura"
                onClick={() => navigateTo('appearance')}
              />
              <SettingsMenuRow
                icon={<LayoutGrid className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Widget"
                onClick={() => navigateTo('widget')}
              />
            </div>
          </div>

          {/* FEED E NOTIFICHE */}
          <div className="space-y-1.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Notizie
            </h2>
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
              <SettingsMenuRow
                icon={<Rss className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Preferenze feed"
                onClick={() => navigateTo('feedPreferences')}
              />
              <SettingsMenuRow
                icon={<Bell className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Notifiche"
                rightText={unreadNotifCount > 0 ? String(unreadNotifCount) : undefined}
                showDot={unreadNotifCount > 0}
                onClick={() => navigateTo('notifications')}
              />
            </div>
          </div>

          {/* GESTIONE */}
          <div className="space-y-1.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Gestione app
            </h2>
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
              <SettingsMenuRow
                icon={<UserCircle2 className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Account e dati"
                showDot={hasAccountAttention}
                onClick={() => navigateTo('cloud', 'main', { accountSection: 'menu' })}
              />
              <SettingsMenuRow
                icon={<BatteryCharging className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Prestazioni e batteria"
                onClick={() => navigateTo('performance')}
              />
              <SettingsMenuRow
                icon={<Database className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Archiviazione e cache"
                onClick={() => navigateTo('dataPrivacy')}
              />
            </div>
          </div>

          {/* SUPPORTO */}
          <div className="space-y-1.5">
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
              Supporto
            </h2>
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
              {IS_MIGRATION_PREVIEW ? (
                <p className="p-3 text-xs text-pal-muted dark:text-pal-lilac">Copia di migrazione: gli aggiornamenti sono disattivati. Non sostituisce FeedMiao.</p>
              ) : <SettingsMenuRow
                icon={<RefreshCw className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Aggiornamento app"
                rightText={hasUpdateAvailable ? updateCheck?.release?.version : undefined}
                showDot={hasUpdateAvailable}
                onClick={() => navigateTo('updates')}
              />}
              <SettingsMenuRow
                icon={<Info className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Informazioni e assistenza"
                onClick={() => navigateTo('about')}
              />
            </div>
          </div>
          <p className="text-center text-xs text-pal-muted dark:text-pal-lilac/70">FeedMiao v{installedVersion}</p>
        </div>
      )}
    </section>
  );
}
