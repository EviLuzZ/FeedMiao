import { type ReactNode, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BatteryCharging,
  Bell,
  BookOpen,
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
  Trash2,
  UserCircle2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CloudSyncStatus } from '../hooks/useCloudSync';
import {
  computeReadingStats,
  type ComputedReadingStats,
  type ReadingSession,
  type StatsRange,
} from '../hooks/useReadingStats';
import {
  COLOR_PALETTE_OPTIONS,
  FONT_PRESET_OPTIONS,
  TEXT_SIZE_OPTIONS,
  formatDurationIt,
  formatRelativeTimeIt,
  type Article,
  type ColorPalette,
  type FeedSource,
  type FontPreset,
  type TextSize,
  type ThemeMode,
} from '../types/feed';
import { APP_NAME } from '../lib/appInfo';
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
  type PerformanceSubSection,
  type ReadingSubSection,
  type SettingsSubViewId,
} from '../lib/settingsPrefs';
import type { NavVisibility } from '../lib/statusFormatting';
import type { TtsRate, TtsVoiceId } from '../lib/tts';
import { AppUpdateView } from './AppUpdateView';
import { SourceFavicon } from './ArticleImage';
import { BugReportView } from './BugReportView';
import { CloudSyncView } from './CloudSyncView';
import { AppIcon } from './FeedMiaoLogo';
import { NotificationsView } from './NotificationsView';
import { PerformanceBatteryView } from './PerformanceBatteryView';
import { SettingsAboutView } from './SettingsAboutView';
import { SettingsDataPrivacyView } from './SettingsDataPrivacyView';
import { SettingsReadingView } from './SettingsReadingView';
import { SettingsSourcesView } from './SettingsSourcesView';
import { SettingsWidgetView } from './SettingsWidgetView';

interface SettingsViewProps {
  sessions: ReadingSession[];
  allTimeSummary?: ComputedReadingStats;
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
  onOpenFeedView: () => void;
  customCategoriesCount: number;
  notificationSettings: NotificationSettings;
  onUpdateNotificationSettings: (next: NotificationSettings) => void;
  notificationHistory: TagNotificationItem[];
  onMarkAllNotificationsRead: () => void;
  onClearNotificationHistory: () => void;
  onOpenNotificationItem: (item: TagNotificationItem) => void;
  availableCategories: string[];
  lastUpdated: string | null;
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
  renderSites: (onBack: () => void) => ReactNode;
  renderTelegram: (onBack: () => void) => ReactNode;
  telegramChannelCount: number;
  telegramActiveCount: number;
  telegramTagCount: number;
  youtubeCount?: number;
  amazonCount?: number;
  onOpenYouTubeSources?: () => void;
  onOpenAmazonSources?: () => void;
  initialSubView?: 'main' | 'sites' | 'telegram' | 'notifications' | 'cloud';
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

const RANGE_OPTIONS: Array<{ id: StatsRange; label: string }> = [
  { id: '7d', label: '7 giorni' },
  { id: '30d', label: '30 giorni' },
  { id: 'all', label: 'Tutto' },
];

const CHART_SHADES = [
  'var(--pal-royal)',
  'var(--pal-amethyst)',
  'var(--pal-deep)',
  'var(--pal-lilac)',
  'var(--pal-muted)',
];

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
  allTimeSummary: externalAllTimeSummary,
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
  onOpenFeedView,
  customCategoriesCount,
  notificationSettings,
  onUpdateNotificationSettings,
  notificationHistory,
  onMarkAllNotificationsRead,
  onClearNotificationHistory,
  onOpenNotificationItem,
  availableCategories,
  lastUpdated,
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
  renderSites,
  renderTelegram,
  telegramChannelCount,
  telegramActiveCount,
  telegramTagCount,
  youtubeCount = 0,
  amazonCount = 0,
  onOpenYouTubeSources,
  onOpenAmazonSources,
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
  const [performanceInitialSection, setPerformanceInitialSection] =
    useState<PerformanceSubSection>('menu');
  const [readingInitialSection, setReadingInitialSection] = useState<ReadingSubSection>('menu');
  const [searchQuery, setSearchQuery] = useState('');
  const amoledEnabled = useAmoledEnabled();

  const [range, setRange] = useState<StatsRange>('30d');
  const [confirmReset, setConfirmReset] = useState(false);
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
      performanceSection?: PerformanceSubSection;
      readingSection?: ReadingSubSection;
    }
  ) => {
    setAccountInitialSection(options?.accountSection ?? 'menu');
    setNotificationInitialSection(options?.notificationSection ?? 'menu');
    setPerformanceInitialSection(options?.performanceSection ?? 'menu');
    setReadingInitialSection(options?.readingSection ?? 'menu');
    setReturnTarget(parent);
    setSubView(next);
  };

  const handleBackFromChild = () => {
    if (
      subView === 'sites' ||
      subView === 'telegram' ||
      subView === 'stats' ||
      subView === 'updates' ||
      subView === 'bugReport'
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
  }, [subView]);

  useEffect(() => {
    if (navigationNonce > 0) {
      setAccountInitialSection('menu');
      setNotificationInitialSection('menu');
      setPerformanceInitialSection('menu');
      setReadingInitialSection('menu');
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

  const allTimeSummary = useMemo(
    () => externalAllTimeSummary ?? computeReadingStats(sessions, 'all'),
    [externalAllTimeSummary, sessions]
  );

  const stats = useMemo(
    () => (range === 'all' ? allTimeSummary : computeReadingStats(sessions, range)),
    [sessions, range, allTimeSummary]
  );

  const feedFaviconById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of feeds) map.set(f.id, f.faviconUrl);
    return map;
  }, [feeds]);

  const maxDailySeconds = useMemo(
    () => Math.max(60, ...stats.dailyActivity.map((d) => d.seconds)),
    [stats.dailyActivity]
  );

  const trendChart = useMemo(() => {
    const pts = stats.dailyActivity.map((day, idx) => {
      const x = (idx + 0.5) * (280 / 7);
      const ratio = Math.min(1, day.seconds / maxDailySeconds);
      const y = 110 - ratio * 98;
      return { x, y, seconds: day.seconds };
    });
    const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    return { pts, poly };
  }, [stats.dailyActivity, maxDailySeconds]);

  const donutSegments = useMemo(() => {
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    const topCats = stats.byCategory.slice(0, 5);
    const totalShownSec = topCats.reduce((acc, c) => acc + c.seconds, 0);
    if (totalShownSec <= 0) return [];

    let offset = 0;
    return topCats.map((cat, idx) => {
      const fraction = cat.seconds / totalShownSec;
      const dashLength = Math.max(3, fraction * circumference);
      const seg = {
        category: cat.category,
        seconds: cat.seconds,
        percentage: cat.percentage,
        color: CHART_SHADES[idx % CHART_SHADES.length],
        dashArray: `${dashLength} ${circumference - dashLength}`,
        dashOffset: -offset,
      };
      offset += dashLength;
      return seg;
    });
  }, [stats.byCategory]);

  const searchResults = useMemo(() => searchSettingsCatalog(searchQuery), [searchQuery]);

  /* -------------------------------------------------------------------------- */
  /* SUBVIEWS                                                                   */
  /* -------------------------------------------------------------------------- */

  if (subView === 'cloud' && cloudSync) {
    return (
      <CloudSyncView
        onBack={() => setSubView('main')}
        initialSection={accountInitialSection}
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
        <MinimalSubHeader title="Aspetto" onBack={() => setSubView('main')} />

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
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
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
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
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
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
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

  if (subView === 'reading') {
    return (
      <SettingsReadingView
        initialSection={readingInitialSection}
        textSize={textSize}
        onSetTextSize={onSetTextSize}
        fontPreset={fontPreset}
        onSetFontPreset={onSetFontPreset}
        ttsVoice={ttsVoice}
        ttsDeviceVoiceUri={ttsDeviceVoiceUri}
        onSetTtsDeviceVoiceUri={onSetTtsDeviceVoiceUri}
        ttsRate={ttsRate}
        onSetTtsRate={onSetTtsRate}
        groupDuplicates={groupDuplicates}
        onToggleGroupDuplicates={onToggleGroupDuplicates}
        mutedKeywords={mutedKeywords}
        onUpdateMutedKeywords={onUpdateMutedKeywords}
        onBack={() => setSubView('main')}
      />
    );
  }

  if (subView === 'sources') {
    return (
      <SettingsSourcesView
        feeds={feeds}
        telegramChannelCount={telegramChannelCount}
        telegramActiveCount={telegramActiveCount}
        telegramTagCount={telegramTagCount}
        youtubeCount={youtubeCount}
        amazonCount={amazonCount}
        availableCategoriesCount={availableCategories.length}
        customCategoriesCount={customCategoriesCount}
        rssAlertTagsCount={notificationSettings.tags.length}
        onOpenSites={() => navigateTo('sites', 'sources')}
        onOpenTelegram={() => navigateTo('telegram', 'sources')}
        onOpenYouTube={onOpenYouTubeSources}
        onOpenAmazon={onOpenAmazonSources}
        onOpenNotifications={() => navigateTo('notifications', 'sources')}
        onBack={() => setSubView('main')}
      />
    );
  }

  if (subView === 'sites') {
    return <>{renderSites(handleBackFromChild)}</>;
  }

  if (subView === 'telegram') {
    return <>{renderTelegram(handleBackFromChild)}</>;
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
        initialSection={performanceInitialSection}
        notificationSettings={notificationSettings}
        onUpdateNotificationSettings={onUpdateNotificationSettings}
        lastFeedSuccessAt={lastUpdated}
        loadingFeeds={loadingFeeds}
        onRefreshFeeds={onRefreshFeeds}
        savedCount={savedCount}
        offlineArticlesCount={articles.length}
        onAfterClearCache={onAfterClearCache}
        onOpenDataPrivacy={() => navigateTo('dataPrivacy', 'main')}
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
        onExportBackup={onExportBackup}
        onImportBackupText={onImportBackupText}
        onClearArchive={onClearArchive}
        onAfterClearCache={onAfterClearCache}
        onBack={() => setSubView('main')}
      />
    );
  }

  if (subView === 'stats') {
    return (
      <section className="max-w-2xl mx-auto space-y-5 pb-6">
        <MinimalSubHeader
          title="Statistiche di lettura"
          onBack={() => {
            setConfirmReset(false);
            handleBackFromChild();
          }}
        />

        {/* Intervallo */}
        <div
          role="radiogroup"
          aria-label="Intervallo statistiche"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08]"
        >
          {RANGE_OPTIONS.map((opt) => {
            const active = range === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setRange(opt.id)}
                className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                    : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* RIEPILOGO */}
        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Riepilogo
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden grid grid-cols-2 sm:grid-cols-4">
            <div className="p-4 border-b border-r sm:border-b-0 border-pal-lilac/40 dark:border-white/[0.07]">
              <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac/80">
                Tempo di lettura
              </p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-pal-deep dark:text-pal-mist">
                {stats.totalSeconds > 0 ? formatDurationIt(stats.totalSeconds) : '0 min'}
              </p>
            </div>
            <div className="p-4 border-b sm:border-b-0 sm:border-r border-pal-lilac/40 dark:border-white/[0.07]">
              <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac/80">
                Articoli letti
              </p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-pal-deep dark:text-pal-mist">
                {stats.uniqueArticles}
              </p>
            </div>
            <div className="p-4 border-r border-pal-lilac/40 dark:border-white/[0.07]">
              <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac/80">
                Media articolo
              </p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-pal-deep dark:text-pal-mist">
                {stats.avgSecondsPerArticle > 0 ? formatDurationIt(stats.avgSecondsPerArticle) : '—'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac/80">
                Più letta
              </p>
              <p className="mt-1 font-editorial text-base font-semibold text-pal-royal dark:text-pal-amethyst truncate">
                {stats.topCategory || '—'}
              </p>
            </div>
          </div>
        </div>

        {/* ANDAMENTO */}
        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Andamento
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
            <div className="p-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                  Ultimi 7 giorni
                </p>
                <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  {stats.activeDays} {stats.activeDays === 1 ? 'giorno attivo' : 'giorni attivi'}
                </span>
              </div>

              <div className="mt-4 flex gap-2.5 items-stretch">
                <div
                  aria-hidden="true"
                  className="flex flex-col justify-between pb-6 pt-3 text-[10px] font-mono tabular-nums text-pal-subtle dark:text-pal-amethyst text-right w-7 shrink-0"
                >
                  <span>{Math.max(1, Math.round(maxDailySeconds / 60))}m</span>
                  <span>{Math.max(1, Math.round(maxDailySeconds / 120))}m</span>
                  <span>0m</span>
                </div>

                <div className="relative flex-1 min-w-0">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-3 bottom-6 flex flex-col justify-between"
                  >
                    <div className="border-t border-dashed border-pal-lilac/55 dark:border-white/[0.08]" />
                    <div className="border-t border-dashed border-pal-lilac/55 dark:border-white/[0.08]" />
                    <div className="border-t border-pal-lilac/75 dark:border-white/[0.12]" />
                  </div>

                  <svg
                    viewBox="0 0 280 112"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-3 h-[112px] w-full z-20 overflow-visible"
                  >
                    <polyline
                      fill="none"
                      stroke="var(--pal-royal)"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={trendChart.poly}
                      className="dark:stroke-pal-amethyst opacity-80"
                    />
                    {trendChart.pts.map((p, i) => (
                      <circle
                        key={i}
                        cx={p.x}
                        cy={p.y}
                        r={p.seconds > 0 ? 3.5 : 2.5}
                        className={
                          p.seconds > 0
                            ? 'fill-pal-royal dark:fill-pal-mist'
                            : 'fill-pal-lilac dark:fill-pal-amethyst/45'
                        }
                      />
                    ))}
                  </svg>

                  <div
                    className="relative z-10 grid grid-cols-7 gap-2 items-end h-[148px] pt-3"
                    aria-label="Grafico tempo di lettura negli ultimi 7 giorni"
                  >
                    {stats.dailyActivity.map((day, idx) => {
                      const heightPct =
                        day.seconds > 0
                          ? Math.max(10, Math.round((day.seconds / maxDailySeconds) * 100))
                          : 3;
                      const isToday = idx === stats.dailyActivity.length - 1;
                      return (
                        <div
                          key={day.dateKey}
                          className="flex flex-col items-center justify-end h-full gap-1.5"
                          title={`${day.dayLabel}: ${formatDurationIt(day.seconds)} · ${day.articles} articoli`}
                        >
                          <div className="w-full flex-1 flex items-end px-0.5">
                            <div
                              style={{ height: `${heightPct}%` }}
                              className={`w-full rounded-t-md transition-all duration-300 ${
                                day.seconds === 0
                                  ? 'bg-pal-lilac/35 dark:bg-white/[0.08]'
                                  : isToday
                                    ? 'bg-pal-royal/30 dark:bg-pal-amethyst/35'
                                    : 'bg-pal-amethyst/25 dark:bg-pal-amethyst/22'
                              }`}
                            />
                          </div>
                          <span
                            className={`text-[11px] font-medium h-5 flex items-center ${
                              isToday
                                ? 'text-pal-deep dark:text-pal-mist font-semibold'
                                : 'text-pal-muted dark:text-pal-lilac'
                            }`}
                          >
                            {day.dayLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                  Categorie lette
                </p>
                <span className="text-xs text-pal-muted dark:text-pal-lilac/80">Per tempo speso</span>
              </div>

              <div className="mt-4 flex flex-col sm:flex-row items-center gap-5">
                <div className="relative w-32 h-32 shrink-0">
                  <svg
                    viewBox="0 0 144 144"
                    className="w-full h-full -rotate-90"
                    role="img"
                    aria-label="Grafico a ciambella delle categorie lette"
                  >
                    <circle
                      cx="72"
                      cy="72"
                      r="56"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="18"
                      className="text-pal-lilac/35 dark:text-white/[0.08]"
                    />
                    {donutSegments.map((seg) => (
                      <circle
                        key={seg.category}
                        cx="72"
                        cy="72"
                        r="56"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="18"
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        strokeLinecap="butt"
                      />
                    ))}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                    <span className="font-mono tabular-nums text-sm font-semibold text-pal-deep dark:text-pal-mist">
                      {stats.totalSeconds > 0 ? formatDurationIt(stats.totalSeconds) : '0 min'}
                    </span>
                    <span className="text-[10px] text-pal-muted dark:text-pal-lilac">totale</span>
                  </div>
                </div>

                {donutSegments.length > 0 ? (
                  <div className="w-full flex-1 space-y-2 min-w-0">
                    {donutSegments.map((seg) => (
                      <div
                        key={seg.category}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            aria-hidden="true"
                            style={{ backgroundColor: seg.color }}
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                          />
                          <span className="font-medium text-pal-deep dark:text-pal-mist truncate">
                            {seg.category}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80 shrink-0">
                          {seg.percentage}% · {formatDurationIt(seg.seconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="w-full flex-1 space-y-2.5 text-center sm:text-left">
                    <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/80">
                      Il grafico si aggiorna automaticamente appena leggi il primo articolo dal tuo feed.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenFeedView}
                      className="inline-flex items-center min-h-[42px] px-4 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-xs font-semibold text-white dark:text-pal-dark-bg"
                    >
                      Vai al feed
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* FONTI E CRONOLOGIA */}
        {stats.totalSessions > 0 &&
          (stats.bySource.length > 0 || stats.recentSessions.length > 0) && (
            <div className="space-y-1.5">
              <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
                Fonti e cronologia
              </h2>
              <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden divide-y divide-pal-lilac/40 dark:divide-white/[0.07]">
                {stats.bySource.length > 0 && (
                  <div className="p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                        Siti più letti
                      </p>
                      <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                        {stats.bySource.length} {stats.bySource.length === 1 ? 'fonte' : 'fonti'}
                      </span>
                    </div>

                    <div className="mt-2.5 divide-y divide-pal-lilac/40 dark:divide-white/[0.06]">
                      {stats.bySource.slice(0, 6).map((src) => (
                        <div
                          key={src.feedId || src.sourceName}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SourceFavicon
                              src={feedFaviconById.get(src.feedId) || ''}
                              name={src.sourceName}
                              size="md"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-pal-deep dark:text-pal-mist truncate">
                                {src.sourceName}
                              </p>
                              <p className="text-[11px] text-pal-muted dark:text-pal-lilac/80">
                                {src.category} · {src.articles}{' '}
                                {src.articles === 1 ? 'articolo' : 'articoli'}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-mono tabular-nums font-semibold text-pal-royal dark:text-pal-amethyst shrink-0">
                            {formatDurationIt(src.seconds)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {stats.recentSessions.length > 0 && (
                  <div className="p-4">
                    <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                      Letture recenti
                    </p>
                    <div className="mt-2.5 divide-y divide-pal-lilac/40 dark:divide-white/[0.06]">
                      {stats.recentSessions.slice(0, 5).map((item) => (
                        <div key={item.id} className="py-2.5 space-y-0.5">
                          <p className="text-sm font-medium text-pal-deep dark:text-pal-mist line-clamp-2 leading-snug">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-pal-muted dark:text-pal-lilac/80">
                            {item.sourceName} · {formatDurationIt(item.durationSec)} ·{' '}
                            {formatRelativeTimeIt(item.startedAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

        {/* REGISTRAZIONE */}
        <div className="space-y-1.5">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Registrazione
          </h2>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
            <div className="px-4 py-3 min-h-[58px] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist leading-snug">
                  Registra statistiche di lettura
                </p>
                <p className="text-[12px] text-pal-muted dark:text-pal-lilac/80">
                  Salva tempi e argomenti letti solo in locale sul dispositivo.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={trackingEnabled}
                aria-label="Attiva registrazione statistiche di lettura"
                onClick={() => onToggleTracking(!trackingEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
                  trackingEnabled
                    ? 'bg-pal-royal dark:bg-pal-amethyst'
                    : 'bg-pal-lilac/80 dark:bg-white/[0.18]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg shadow-xs transition-transform ${
                    trackingEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {sessions.length > 0 && (
              confirmReset ? (
                <div className="px-4 py-3.5 space-y-2.5 bg-rose-50/40 dark:bg-rose-500/[0.05]">
                  <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
                    Vuoi eliminare tutta la cronologia e i tempi di lettura salvati?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClearStats();
                        setConfirmReset(false);
                      }}
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
                    >
                      Conferma azzeramento
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-[44px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-white/[0.1] text-xs font-medium text-pal-muted dark:text-pal-lilac"
                    >
                      Annulla
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="w-full px-4 py-3 min-h-[50px] hover:bg-rose-50/70 dark:hover:bg-rose-500/[0.08] flex items-center gap-3.5 text-left transition-colors"
                >
                  <Trash2
                    className="w-[19px] h-[19px] text-rose-600 dark:text-rose-400 shrink-0"
                    strokeWidth={1.8}
                  />
                  <span className="text-[14.5px] font-medium text-rose-600 dark:text-rose-400">
                    Azzera statistiche
                  </span>
                </button>
              )
            )}
          </div>
        </div>
      </section>
    );
  }

  if (subView === 'about') {
    return (
      <SettingsAboutView
        installedVersion={installedVersion}
        savedGitHubRepo={savedGitHubRepo}
        updateCheck={updateCheck}
        recordedErrorCount={recordedErrorCount}
        onOpenUpdates={() => navigateTo('updates', 'about')}
        onOpenBugReport={() => navigateTo('bugReport', 'about')}
        onBack={() => setSubView('main')}
      />
    );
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
                    navigateTo(entry.target, 'main', {
                      accountSection: entry.accountSection,
                      notificationSection: entry.notificationSection,
                      performanceSection: entry.performanceSection,
                      readingSection: entry.readingSection,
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
                title="Aspetto"
                onClick={() => navigateTo('appearance')}
              />
              <SettingsMenuRow
                icon={<BookOpen className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Lettura e contenuti"
                onClick={() => navigateTo('reading')}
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
              Feed e notifiche
            </h2>
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
              <SettingsMenuRow
                icon={<Rss className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Fonti"
                onClick={() => navigateTo('sources')}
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
              Gestione
            </h2>
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
              <SettingsMenuRow
                icon={<UserCircle2 className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Account"
                showDot={hasAccountAttention}
                onClick={() =>
                  cloudSync
                    ? navigateTo('cloud', 'main', { accountSection: 'menu' })
                    : navigateTo('dataPrivacy')
                }
              />
              <SettingsMenuRow
                icon={<BatteryCharging className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Prestazioni e batteria"
                onClick={() => navigateTo('performance')}
              />
              <SettingsMenuRow
                icon={<BarChart3 className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Statistiche di lettura"
                onClick={() => navigateTo('stats')}
              />
              <SettingsMenuRow
                icon={<Database className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Dati e privacy"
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
              <SettingsMenuRow
                icon={<Info className="w-[19px] h-[19px]" strokeWidth={1.8} />}
                title="Informazioni e assistenza"
                rightText={installedVersion}
                showDot={hasUpdateAvailable}
                onClick={() => navigateTo('about')}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
