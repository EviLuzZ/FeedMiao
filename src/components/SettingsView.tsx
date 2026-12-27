import { type ChangeEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  BarChart3,
  Bell,
  Bug,
  Check,
  ChevronRight,
  Cloud,
  Download,
  HardDriveDownload,
  LayoutGrid,
  Loader2,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Rss,
  Send,
  ShieldCheck,
  Smartphone,
  Square,
  Sun,
  Trash2,
  Type,
  Upload,
  Volume2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CloudSyncStatus } from '../hooks/useCloudSync';
import {
  computeReadingStats,
  type ComputedReadingStats,
  type ReadingSession,
  type StatsRange,
} from '../hooks/useReadingStats';
import { useSpeechPlayer } from '../hooks/useSpeechPlayer';
import {
  formatTtsRate,
  hasNativeAndroidTts,
  listDeviceItalianVoices,
  listItalianBrowserVoices,
  openNativeTtsSettings,
  TTS_RATE_OPTIONS,
  type DeviceVoiceOption,
  type TtsRate,
  type TtsVoiceId,
} from '../lib/tts';
import {
  COLOR_PALETTE_OPTIONS,
  FONT_PRESET_OPTIONS,
  TEXT_SIZE_OPTIONS,
  formatDurationIt,
  formatRelativeTimeIt,
  type Article,
  type ColorPalette,
  type DesignStyle,
  type FeedSource,
  type FontPreset,
  type TextSize,
  type ThemeMode,
} from '../types/feed';
import { APP_ICON_URL, APP_NAME } from '../lib/appInfo';
import { getArchiveStorageBytes } from '../lib/articleArchive';
import { useBackHandler } from '../lib/backNavigation';
import {
  canPinNativeWidget,
  requestPinNativeWidget,
  syncNativeWidget,
  syncNativeWidgetTextSize,
} from '../lib/clientRss';
import {
  WIDGET_TEXT_SIZE_OPTIONS,
  getWidgetTextSizeOption,
  readWidgetTextSize,
  writeWidgetTextSize,
  type WidgetTextSize,
} from '../lib/widgetSettings';
import {
  readErrorLogs,
  subscribeErrorStore,
} from '../lib/errorLogger';
import {
  checkGitHubUpdate,
  formatBytesIt,
  getCachedUpdateCheck,
  getEffectiveInstalledVersion,
  getSavedGitHubRepo,
  shouldAutoCheckUpdates,
  type UpdateCheckResult,
} from '../lib/appUpdater';
import {
  AUTO_REFRESH_OPTIONS,
  type NotificationSettings,
  type TagNotificationItem,
} from '../lib/notifications';
import { downloadOpmlFile, type DigestSettings } from '../lib/readerTools';
import { type NavVisibility } from '../lib/statusFormatting';
import { AppUpdateView } from './AppUpdateView';
import { SourceFavicon } from './ArticleImage';
import { BugReportView } from './BugReportView';
import { CloudSyncView } from './CloudSyncView';
import { NotificationsView } from './NotificationsView';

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
  designStyle: DesignStyle;
  onSetDesignStyle: (style: DesignStyle) => void;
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

// Dynamic palette shades for donut & bar visualizations
const CHART_SHADES = [
  'var(--pal-royal)',
  'var(--pal-amethyst)',
  'var(--pal-deep)',
  'var(--pal-lilac)',
  'var(--pal-muted)',
];

function SettingsRow({
  icon,
  title,
  subtitle,
  highlightSubtitle = false,
  showBadge = false,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  subtitle: ReactNode;
  highlightSubtitle?: boolean;
  showBadge?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full px-4 py-3 hover:bg-pal-mist/75 dark:hover:bg-white/[0.04] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative h-9 w-9 rounded-xl bg-pal-royal/10 dark:bg-pal-amethyst/18 text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0">
          {icon}
          {showBadge && (
            <span
              aria-hidden="true"
              className="absolute top-1 right-1 h-2 w-2 rounded-full bg-pal-royal dark:bg-pal-amethyst ring-2 ring-white dark:ring-pal-dark-card"
            />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist leading-snug truncate">
            {title}
          </p>
          <p
            className={`text-xs leading-snug truncate ${
              highlightSubtitle
                ? 'font-semibold text-pal-royal dark:text-pal-amethyst'
                : 'text-pal-muted dark:text-pal-lilac/85'
            }`}
          >
            {subtitle}
          </p>
        </div>
      </div>
      <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/70 shrink-0" />
    </button>
  );
}

function SettingsGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-pal-muted dark:text-pal-lilac/80">
        {title}
      </h2>
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 divide-y divide-pal-lilac/45 dark:divide-white/[0.06] overflow-hidden">
        {children}
      </div>
    </div>
  );
}

function SubViewHeader({
  title,
  subtitle,
  onBack,
  rightSlot,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  rightSlot?: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Torna alle opzioni</span>
      </button>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
            {title}
          </h1>
          <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
            {subtitle}
          </p>
        </div>
        {rightSlot}
      </div>
    </div>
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
  designStyle,
  onSetDesignStyle,
  colorPalette,
  onSetColorPalette,
  textSize,
  onSetTextSize,
  fontPreset,
  onSetFontPreset,
  navVisibility,
  onUpdateNavVisibility,
  ttsVoice,
  onSetTtsVoice,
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
  initialSubView = 'main',
  navigationNonce = 0,
  cloudSync,
  showAppIcon = true,
}: SettingsViewProps) {
  const [subView, setSubView] = useState<
    | 'main'
    | 'sites'
    | 'telegram'
    | 'stats'
    | 'appearance'
    | 'typography'
    | 'voice'
    | 'widget'
    | 'notifications'
    | 'cloud'
    | 'backup'
    | 'updates'
    | 'bugReport'
  >(initialSubView);
  const [range, setRange] = useState<StatsRange>('30d');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClearArchive, setConfirmClearArchive] = useState(false);
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [widgetTextSize, setWidgetTextSize] = useState<WidgetTextSize>(() =>
    readWidgetTextSize()
  );
  const [backupNotice, setBackupNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [recordedErrorCount, setRecordedErrorCount] = useState<number>(
    () => readErrorLogs().length
  );
  const [updateCheck, setUpdateCheck] = useState<UpdateCheckResult | null>(() => {
    const repo = getSavedGitHubRepo();
    return repo ? getCachedUpdateCheck(repo) : null;
  });
  const installedVersion = getEffectiveInstalledVersion();
  const savedGitHubRepo = getSavedGitHubRepo();

  const voicePreview = useSpeechPlayer({
    voice: ttsVoice,
    rate: ttsRate,
    deviceVoiceUri: ttsDeviceVoiceUri,
  });
  const stopVoicePreviewRef = useRef(voicePreview.stop);
  stopVoicePreviewRef.current = voicePreview.stop;
  const [deviceVoices, setDeviceVoices] = useState<DeviceVoiceOption[]>(() =>
    listItalianBrowserVoices()
  );
  const [loadingVoices, setLoadingVoices] = useState(false);

  const loadVoices = useRef(() => {});
  loadVoices.current = () => {
    setLoadingVoices(true);
    void listDeviceItalianVoices()
      .then((voices) => {
        setDeviceVoices(voices);
      })
      .finally(() => setLoadingVoices(false));
  };

  useEffect(() => {
    loadVoices.current();
    if (hasNativeAndroidTts()) return undefined;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
    const syncVoices = () => setDeviceVoices(listItalianBrowserVoices());
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', syncVoices);
      return () => synth.removeEventListener('voiceschanged', syncVoices);
    }
    return undefined;
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (subView !== 'voice') {
      stopVoicePreviewRef.current();
    } else {
      loadVoices.current();
    }
  }, [subView]);

  useEffect(() => {
    if (navigationNonce > 0) {
      setSubView(initialSubView);
    }
  }, [navigationNonce, initialSubView]);

  useBackHandler(subView !== 'main', 60, () => {
    setSubView('main');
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
        // Silent background check: ignore transient offline errors
      });
    return () => controller.abort();
  }, [savedGitHubRepo]);

  const currentSizeIndex = Math.max(
    0,
    TEXT_SIZE_OPTIONS.findIndex((opt) => opt.id === textSize)
  );
  const currentSizeOption = TEXT_SIZE_OPTIONS[currentSizeIndex];
  const currentFontOption =
    FONT_PRESET_OPTIONS.find((opt) => opt.id === fontPreset) ??
    FONT_PRESET_OPTIONS[0];
  const currentPaletteOption =
    COLOR_PALETTE_OPTIONS.find((opt) => opt.id === colorPalette) ??
    COLOR_PALETTE_OPTIONS[0];
  const activeDeviceVoiceOption = useMemo(() => {
    if (deviceVoices.length === 0) {
      return { uri: '', name: 'Voce del dispositivo', lang: 'it-IT' };
    }
    return deviceVoices.find((v) => v.uri === ttsDeviceVoiceUri) ?? deviceVoices[0];
  }, [deviceVoices, ttsDeviceVoiceUri]);
  const themeLabel =
    theme === 'dark' ? 'Scuro' : theme === 'auto' ? 'Automatico' : 'Chiaro';

  const stepTextSize = (delta: -1 | 1) => {
    const nextIdx = Math.min(
      TEXT_SIZE_OPTIONS.length - 1,
      Math.max(0, currentSizeIndex + delta)
    );
    onSetTextSize(TEXT_SIZE_OPTIONS[nextIdx].id);
  };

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
    for (const f of feeds) {
      map.set(f.id, f.faviconUrl);
    }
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

  // Build SVG donut chart segments for top 5 categories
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

  if (subView === 'stats') {
    return (
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-5">
        <SubViewHeader
          title="Statistiche di lettura"
          subtitle="Cosa leggi e quanto tempo dedichi ai tuoi siti."
          onBack={() => {
            setConfirmReset(false);
            setSubView('main');
          }}
          rightSlot={
            <div
              role="radiogroup"
              aria-label="Intervallo statistiche"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 self-start sm:self-auto"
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
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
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
          }
        />

        {/* Unified 4-cell KPI Card */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden grid grid-cols-2 sm:grid-cols-4">
          <div className="p-4 border-b border-r sm:border-b-0 border-pal-lilac/50 dark:border-pal-amethyst/20">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
              Tempo di lettura
            </p>
            <p className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {stats.totalSeconds > 0 ? formatDurationIt(stats.totalSeconds) : '0 min'}
            </p>
          </div>

          <div className="p-4 border-b sm:border-b-0 sm:border-r border-pal-lilac/50 dark:border-pal-amethyst/20">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
              Articoli letti
            </p>
            <p className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {stats.uniqueArticles}
            </p>
          </div>

          <div className="p-4 border-r border-pal-lilac/50 dark:border-pal-amethyst/20">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
              Media articolo
            </p>
            <p className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {stats.avgSecondsPerArticle > 0
                ? formatDurationIt(stats.avgSecondsPerArticle)
                : '—'}
            </p>
          </div>

          <div className="p-4">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
              Più letta
            </p>
            <p className="mt-1 font-editorial text-base sm:text-lg font-semibold text-pal-royal dark:text-pal-mist truncate">
              {stats.topCategory || '—'}
            </p>
          </div>
        </div>

        {/* Visual Charts: Unified container with hairline divider */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
          {/* Chart 1: 7-Day Reading Duration Bar + Trend Line Chart */}
          <div className="p-4 sm:p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Andamento 7 giorni
              </h2>
              <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac">
                {stats.activeDays}{' '}
                {stats.activeDays === 1 ? 'giorno attivo' : 'giorni attivi'}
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
                  <div className="border-t border-dashed border-pal-lilac/55 dark:border-pal-amethyst/20" />
                  <div className="border-t border-dashed border-pal-lilac/55 dark:border-pal-amethyst/20" />
                  <div className="border-t border-pal-lilac/75 dark:border-pal-amethyst/30" />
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
                    className="dark:stroke-pal-lilac opacity-80"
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
                          : 'fill-pal-lilac dark:fill-pal-amethyst/50'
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
                                ? 'bg-pal-lilac/35 dark:bg-pal-amethyst/15'
                                : isToday
                                  ? 'bg-pal-royal/30 dark:bg-pal-lilac/35'
                                  : 'bg-pal-amethyst/28 dark:bg-pal-amethyst/25'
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

          {/* Chart 2: SVG Donut Chart — Categories by Reading Time */}
          <div className="p-4 sm:p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Categorie lette
              </h2>
              <span className="text-xs text-pal-muted dark:text-pal-lilac">
                Per tempo speso
              </span>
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
                    className="text-pal-lilac/35 dark:text-pal-deep"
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
                    {stats.totalSeconds > 0
                      ? formatDurationIt(stats.totalSeconds)
                      : '0 min'}
                  </span>
                  <span className="text-[10px] text-pal-muted dark:text-pal-lilac">
                    totale
                  </span>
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
                        <span className="font-semibold text-pal-deep dark:text-pal-mist truncate">
                          {seg.category}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-pal-muted dark:text-pal-lilac shrink-0">
                        {seg.percentage}% · {formatDurationIt(seg.seconds)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="w-full flex-1 space-y-2.5 text-center sm:text-left">
                  <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                    Il grafico si aggiorna automaticamente appena leggi il primo articolo dal tuo feed.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenFeedView}
                    className="inline-flex items-center px-3.5 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors"
                  >
                    Vai al feed
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Siti più letti & Letture recenti unified in one card */}
        {stats.totalSessions > 0 &&
          (stats.bySource.length > 0 || stats.recentSessions.length > 0) && (
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
              {stats.bySource.length > 0 && (
                <div className="p-4 sm:p-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                      Siti più letti
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac">
                      {stats.bySource.length}{' '}
                      {stats.bySource.length === 1 ? 'fonte' : 'fonti'}
                    </span>
                  </div>

                  <div className="mt-2.5 divide-y divide-pal-lilac/40 dark:divide-pal-amethyst/18">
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
                            <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                              {src.sourceName}
                            </p>
                            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                              {src.category} ·{' '}
                              <span className="font-mono tabular-nums">
                                {src.articles}{' '}
                                {src.articles === 1 ? 'articolo' : 'articoli'}
                              </span>
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-pal-royal dark:text-pal-lilac shrink-0">
                          {formatDurationIt(src.seconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {stats.recentSessions.length > 0 && (
                <div className="p-4 sm:p-5">
                  <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                    Letture recenti
                  </h2>
                  <div className="mt-2.5 divide-y divide-pal-lilac/40 dark:divide-pal-amethyst/18">
                    {stats.recentSessions.slice(0, 5).map((item) => (
                      <div key={item.id} className="py-2.5 space-y-0.5">
                        <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist line-clamp-2 leading-snug">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                          {item.sourceName}
                          <span aria-hidden="true" className="mx-1.5">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatDurationIt(item.durationSec)}
                          </span>
                          <span aria-hidden="true" className="mx-1.5">
                            ·
                          </span>
                          <span>{formatRelativeTimeIt(item.startedAt)}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

        {/* Privacy Toggle & Reset */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Registra statistiche di lettura
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Salva tempi e argomenti letti solo in locale sul dispositivo.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={trackingEnabled}
              aria-label="Attiva registrazione statistiche di lettura"
              onClick={() => onToggleTracking(!trackingEnabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                trackingEnabled
                  ? 'bg-pal-royal dark:bg-pal-amethyst'
                  : 'bg-pal-lilac/70 dark:bg-pal-deep'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                  trackingEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {sessions.length > 0 && (
            <div className="pt-3 border-t border-pal-lilac/50 dark:border-pal-amethyst/20">
              {confirmReset ? (
                <div className="space-y-2.5">
                  <p className="text-xs text-pal-deep dark:text-pal-mist">
                    Vuoi eliminare tutta la cronologia e i tempi di lettura salvati?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClearStats();
                        setConfirmReset(false);
                      }}
                      className="flex-1 py-2 px-3 rounded-xl bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold transition-colors"
                    >
                      Conferma azzeramento
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="py-2 px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-medium text-pal-muted dark:text-pal-lilac"
                    >
                      Annulla
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Azzera statistiche</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    );
  }

  if (subView === 'appearance') {
    const themeOptions: Array<{
      id: ThemeMode;
      label: string;
      icon: typeof Sun;
    }> = [
      { id: 'light', label: 'Chiaro', icon: Sun },
      { id: 'dark', label: 'Scuro', icon: Moon },
      { id: 'auto', label: 'Auto', icon: Smartphone },
    ];

    return (
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-5">
        <SubViewHeader
          title="Aspetto"
          subtitle="Stile dell’interfaccia, tema chiaro/scuro e colori."
          onBack={() => setSubView('main')}
        />

        {/* Interfaccia: Stile grafica + Tema grouped in one clean card */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
          <div className="p-4 sm:p-5 space-y-3">
            <div className="min-w-0">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Stile grafica
              </h2>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
                {designStyle === 'drawer'
                  ? 'Barra compatta con menù a panino laterale.'
                  : 'Navigazione essenziale e pulita.'}
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label="Stile grafico dell'app"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25"
            >
              <button
                type="button"
                role="radio"
                aria-checked={designStyle === 'minimal'}
                onClick={() => onSetDesignStyle('minimal')}
                className={`inline-flex items-center justify-center min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  designStyle === 'minimal'
                    ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                    : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                }`}
              >
                Minimal
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={designStyle === 'drawer'}
                onClick={() => onSetDesignStyle('drawer')}
                className={`inline-flex items-center justify-center min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  designStyle === 'drawer'
                    ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                    : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                }`}
              >
                Menù a panino
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            <div className="min-w-0">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Tema
              </h2>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
                Automatico segue la modalità del dispositivo.
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label="Tema dell'interfaccia"
              className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25"
            >
              {themeOptions.map((opt) => {
                const active = theme === opt.id;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSetTheme(opt.id)}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                        : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Palette colori: compact swatch grid */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
              Palette colori
            </h2>
            <span className="text-xs text-pal-muted dark:text-pal-lilac truncate">
              {currentPaletteOption.name} · {currentPaletteOption.subtitle}
            </span>
          </div>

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
                  className={`flex flex-col gap-2 p-2.5 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-pal-royal/10 dark:bg-pal-amethyst/20 border-pal-royal dark:border-pal-lilac'
                      : 'bg-pal-mist/65 dark:bg-pal-dark-bg/55 border-pal-lilac/70 dark:border-pal-amethyst/22 hover:bg-pal-lilac/22 dark:hover:bg-pal-deep'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className="flex h-3.5 w-full rounded-md overflow-hidden border border-black/10 dark:border-white/10"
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
                          ? 'bg-pal-royal text-pal-mist dark:bg-pal-lilac dark:text-pal-dark-bg'
                          : 'border border-pal-lilac/90 dark:border-pal-amethyst/40'
                      }`}
                    >
                      {active && <Check className="w-2.5 h-2.5" />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Barra di navigazione: mostra/nascondi sezioni opzionali */}
        {navVisibility && onUpdateNavVisibility && (
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
            <div className="p-4 sm:p-5 space-y-1">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Sezioni nella barra in basso
              </h2>
              <p className="text-xs text-pal-muted dark:text-pal-lilac leading-relaxed">
                Feed, Avvisi e Opzioni restano sempre visibili. Nascondere una sezione non cancella i suoi dati.
              </p>
            </div>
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
              ]
            ).map((item) => {
              const enabled = navVisibility[item.key];
              return (
                <div
                  key={item.key}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-pal-deep dark:text-pal-mist">
                      {item.label}
                    </p>
                    <p className="text-xs text-pal-muted dark:text-pal-lilac">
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
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      enabled
                        ? 'bg-pal-royal dark:bg-pal-amethyst'
                        : 'bg-pal-lilac/80 dark:bg-pal-deep'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-pal-mist shadow-xs transition-transform ${
                        enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  if (subView === 'typography') {
    return (
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-5">
        <SubViewHeader
          title="Scrittura e font"
          subtitle="Anteprima dal vivo, grandezza del testo e carattere."
          onBack={() => setSubView('main')}
        />

        {/* Anteprima + Dimensione testo unified in one card */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
          <div className="p-4 sm:p-5 bg-pal-mist/45 dark:bg-pal-dark-bg/35 space-y-1.5">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
              Anteprima lettura
            </p>
            <p className="font-editorial text-lg font-semibold leading-snug text-pal-deep dark:text-pal-mist">
              Le notizie del giorno, chiare e senza distrazioni.
            </p>
            <p className="text-sm leading-relaxed text-pal-muted dark:text-pal-lilac">
              Così appariranno i titoli e il testo degli articoli nel tuo feed.
            </p>
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Dimensione testo
              </h2>
              <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac">
                {currentSizeOption.label} · {currentSizeOption.short}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepTextSize(-1)}
                disabled={currentSizeIndex === 0}
                aria-label="Rimpicciolisci testo"
                title="Rimpicciolisci testo"
                className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-40 transition-colors shrink-0"
              >
                A−
              </button>

              <div
                role="group"
                aria-label="Dimensione del testo"
                className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 flex-1 min-w-0"
              >
                {TEXT_SIZE_OPTIONS.map((opt) => {
                  const active = textSize === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSetTextSize(opt.id)}
                      className={`min-h-[34px] px-1 rounded-lg text-xs font-semibold transition-colors truncate ${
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

              <button
                type="button"
                onClick={() => stepTextSize(1)}
                disabled={currentSizeIndex === TEXT_SIZE_OPTIONS.length - 1}
                aria-label="Ingrandisci testo"
                title="Ingrandisci testo"
                className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 text-sm font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-40 transition-colors shrink-0"
              >
                A+
              </button>
            </div>
          </div>
        </div>

        {/* Carattere: compact 2-column grid */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
              Carattere
            </h2>
            <span className="text-xs text-pal-muted dark:text-pal-lilac truncate">
              {currentFontOption.name}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Stile del font"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2"
          >
            {FONT_PRESET_OPTIONS.map((opt) => {
              const active = fontPreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSetFontPreset(opt.id)}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-[50px] rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-pal-royal/10 dark:bg-pal-amethyst/22 border-pal-royal dark:border-pal-lilac text-pal-deep dark:text-pal-mist'
                      : 'bg-pal-mist/65 dark:bg-pal-dark-bg/55 border-pal-lilac/70 dark:border-pal-amethyst/22 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-deep'
                  }`}
                >
                  <div className="min-w-0">
                    <p className={`text-sm font-semibold leading-tight truncate ${opt.previewClass}`}>
                      {opt.name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-pal-muted dark:text-pal-lilac truncate">
                      {opt.subtitle}
                    </p>
                  </div>
                  <span
                    className={`flex items-center justify-center h-5 w-5 rounded-full shrink-0 transition-colors ${
                      active
                        ? 'bg-pal-royal text-pal-mist dark:bg-pal-lilac dark:text-pal-dark-bg'
                        : 'border border-pal-lilac/90 dark:border-pal-amethyst/40'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  if (subView === 'voice') {
    const displayedDeviceVoices: DeviceVoiceOption[] =
      deviceVoices.length > 0
        ? deviceVoices
        : [{ uri: '', name: 'Voce del dispositivo', lang: 'it-IT' }];
    const selectedDeviceUri = displayedDeviceVoices.some((v) => v.uri === ttsDeviceVoiceUri)
      ? ttsDeviceVoiceUri
      : displayedDeviceVoices[0].uri;
    const isAndroidNative = hasNativeAndroidTts();

    const handleToggleDeviceSample = (dv: DeviceVoiceOption) => {
      const sampleKey = dv.uri || 'device-default';
      const isSameActive =
        voicePreview.activeKey === sampleKey &&
        (voicePreview.status === 'playing' || voicePreview.status === 'loading');
      if (isSameActive) {
        voicePreview.stop();
        return;
      }
      voicePreview.play(
        'Ciao, questa è la voce italiana gratuita del tuo dispositivo per leggere gli articoli.',
        {
          preferDevice: true,
          deviceVoiceUri: dv.uri,
          key: sampleKey,
        }
      );
    };

    return (
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-5">
        <SubViewHeader
          title="Voce di lettura"
          subtitle="Voce italiana integrata gratuita del dispositivo, utilizzabile anche offline."
          onBack={() => {
            voicePreview.stop();
            setSubView('main');
          }}
        />

        {/* Voci disponibili: clean hairline-divided list */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-pal-lilac/55 dark:border-pal-amethyst/20 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Voce del dispositivo
              </h2>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
                {loadingVoices
                  ? 'Ricerca voci italiane…'
                  : displayedDeviceVoices.length === 1
                    ? '1 voce italiana disponibile'
                    : `${displayedDeviceVoices.length} voci italiane disponibili`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => loadVoices.current()}
              disabled={loadingVoices}
              aria-label="Aggiorna elenco voci"
              title="Aggiorna elenco voci"
              className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/70 dark:border-pal-amethyst/25 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-deep disabled:opacity-50 transition-colors shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loadingVoices ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div
            role="radiogroup"
            aria-label="Voce italiana del dispositivo"
            className="divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/18"
          >
            {displayedDeviceVoices.map((dv) => {
              const sampleKey = dv.uri || 'device-default';
              const active = selectedDeviceUri === dv.uri;
              const isLoadingSample =
                voicePreview.activeKey === sampleKey && voicePreview.status === 'loading';
              const isPlayingSample =
                voicePreview.activeKey === sampleKey && voicePreview.status === 'playing';
              return (
                <div
                  key={sampleKey}
                  className={`flex items-center justify-between gap-3 px-4 sm:px-5 py-3 transition-colors ${
                    active ? 'bg-pal-royal/6 dark:bg-pal-amethyst/12' : ''
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSetTtsDeviceVoiceUri(dv.uri)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac rounded-lg py-0.5"
                  >
                    <span
                      className={`flex items-center justify-center h-5 w-5 rounded-full shrink-0 transition-colors ${
                        active
                          ? 'bg-pal-royal text-pal-mist dark:bg-pal-lilac dark:text-pal-dark-bg'
                          : 'border border-pal-lilac/90 dark:border-pal-amethyst/40'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                        {dv.name}
                        <span className="ml-1.5 text-[11px] font-normal text-pal-muted dark:text-pal-lilac">
                          {dv.lang}
                        </span>
                      </p>
                      <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate">
                        {dv.network ? 'Richiede connessione' : 'Offline'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleDeviceSample(dv)}
                    aria-label={
                      isPlayingSample
                        ? `Ferma anteprima di ${dv.name}`
                        : `Ascolta anteprima di ${dv.name}`
                    }
                    className={`inline-flex items-center justify-center h-8 px-3 rounded-lg text-xs font-semibold gap-1.5 shrink-0 transition-colors ${
                      isPlayingSample || isLoadingSample
                        ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg'
                        : 'bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                    }`}
                  >
                    {isLoadingSample ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : isPlayingSample ? (
                      <Square className="w-2.5 h-2.5 fill-current" />
                    ) : (
                      <Play className="w-2.5 h-2.5 fill-current" />
                    )}
                    <span className="hidden sm:inline">
                      {isLoadingSample ? 'Avvio…' : isPlayingSample ? 'Ferma' : 'Prova'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          {voicePreview.status === 'error' && voicePreview.errorMessage && (
            <p
              role="status"
              className="mx-4 sm:mx-5 mb-3.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 px-3.5 py-2.5 text-xs text-pal-deep dark:text-pal-mist"
            >
              {voicePreview.errorMessage}
            </p>
          )}

          {isAndroidNative && (
            <div className="px-4 sm:px-5 py-3 border-t border-pal-lilac/55 dark:border-pal-amethyst/20 bg-pal-mist/40 dark:bg-pal-dark-bg/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <p className="text-xs text-pal-muted dark:text-pal-lilac">
                Puoi scaricare altre voci italiane dalle impostazioni di Android.
              </p>
              <button
                type="button"
                onClick={() => openNativeTtsSettings()}
                className="inline-flex items-center justify-center h-8 px-3 rounded-lg bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/25 dark:hover:bg-pal-deep transition-colors whitespace-nowrap shrink-0"
              >
                Impostazioni vocali
              </button>
            </div>
          )}
        </div>

        {/* Velocità di lettura: unified segmented control */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Velocità predefinita
              </h2>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
                Modificabile anche durante l’ascolto dell’articolo.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-pal-royal dark:text-pal-lilac shrink-0">
              {formatTtsRate(ttsRate)}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Velocità di lettura predefinita"
            className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25"
          >
            {TTS_RATE_OPTIONS.map((rateOpt) => {
              const active = ttsRate === rateOpt;
              return (
                <button
                  key={rateOpt}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSetTtsRate(rateOpt)}
                  className={`min-h-[38px] px-1 rounded-lg text-xs font-mono tabular-nums font-semibold transition-colors ${
                    active
                      ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                      : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                  }`}
                >
                  {formatTtsRate(rateOpt)}
                </button>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  if (subView === 'widget') {
    const canPin = canPinNativeWidget();
    const currentWidgetSizeIndex = Math.max(
      0,
      WIDGET_TEXT_SIZE_OPTIONS.findIndex((opt) => opt.id === widgetTextSize)
    );
    const currentWidgetSizeOption = getWidgetTextSizeOption(widgetTextSize);

    const handleSetWidgetSize = (nextSize: WidgetTextSize) => {
      setWidgetTextSize(nextSize);
      writeWidgetTextSize(nextSize);
      syncNativeWidgetTextSize(nextSize);
    };

    const stepWidgetSize = (delta: -1 | 1) => {
      const nextIdx = Math.min(
        WIDGET_TEXT_SIZE_OPTIONS.length - 1,
        Math.max(0, currentWidgetSizeIndex + delta)
      );
      handleSetWidgetSize(WIDGET_TEXT_SIZE_OPTIONS[nextIdx].id);
    };

    const handlePinWidget = () => {
      syncNativeWidget(articles, feeds);
      syncNativeWidgetTextSize(widgetTextSize);
      const ok = requestPinNativeWidget();
      setPinNotice(
        ok
          ? 'Richiesta inviata: conferma sul popup del dispositivo per aggiungere il widget alla schermata Home.'
          : 'Tieni premuto su uno spazio vuoto della schermata Home, scegli «Widget» e seleziona FeedMiao.'
      );
    };

    return (
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-5">
        <SubViewHeader
          title="Widget feed"
          subtitle="Dimensione del testo sul widget e aggiunta alla schermata Home."
          onBack={() => {
            setPinNotice(null);
            setSubView('main');
          }}
        />

        {/* Anteprima + Dimensione scrittura unified */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
          <div className="p-4 sm:p-5 bg-pal-mist/45 dark:bg-pal-dark-bg/35 space-y-1">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
              Anteprima titolo nel widget
            </p>
            <p
              className={`font-editorial font-semibold leading-snug text-pal-deep dark:text-pal-mist ${currentWidgetSizeOption.previewClass}`}
            >
              Così appariranno i titoli nel widget.
            </p>
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Dimensione scrittura
              </h2>
              <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac shrink-0">
                {currentWidgetSizeOption.titleSp} pt
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepWidgetSize(-1)}
                disabled={currentWidgetSizeIndex === 0}
                aria-label="Rimpicciolisci scrittura del widget"
                title="Rimpicciolisci scrittura"
                className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-40 transition-colors shrink-0"
              >
                A−
              </button>

              <div
                role="radiogroup"
                aria-label="Dimensione della scrittura del widget"
                className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 flex-1 min-w-0"
              >
                {WIDGET_TEXT_SIZE_OPTIONS.map((opt) => {
                  const active = widgetTextSize === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleSetWidgetSize(opt.id)}
                      className={`min-h-[34px] px-1 rounded-lg text-xs font-semibold transition-colors truncate ${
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

              <button
                type="button"
                onClick={() => stepWidgetSize(1)}
                disabled={currentWidgetSizeIndex === WIDGET_TEXT_SIZE_OPTIONS.length - 1}
                aria-label="Ingrandisci scrittura del widget"
                title="Ingrandisci scrittura"
                className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 text-sm font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-40 transition-colors shrink-0"
              >
                A+
              </button>
            </div>
          </div>
        </div>

        {/* Aggiunta alla schermata Home */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-3.5">
          {canPin && (
            <button
              type="button"
              onClick={handlePinWidget}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Aggiungi alla schermata Home</span>
            </button>
          )}

          {pinNotice && (
            <p className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 px-3.5 py-2.5 text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
              {pinNotice}
            </p>
          )}

          <div className={canPin || pinNotice ? 'pt-3 border-t border-pal-lilac/55 dark:border-pal-amethyst/20 space-y-2' : 'space-y-2'}>
            <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
              Come aggiungerlo su Android / Tablet
            </h2>
            <ol className="space-y-1 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac list-decimal list-inside">
              <li>Tieni premuto su uno spazio vuoto della schermata Home.</li>
              <li>Tocca «Widget» e cerca «{APP_NAME}».</li>
              <li>Trascinalo e ridimensionalo liberamente per scorrere gli articoli.</li>
            </ol>
          </div>
        </div>
      </section>
    );
  }

  if (subView === 'backup') {
    const handleExport = () => {
      const res = onExportBackup();
      setBackupNotice({ tone: res.ok ? 'ok' : 'error', text: res.message });
    };

    const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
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

    const archiveBytes = getArchiveStorageBytes();

    return (
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-5">
        <SubViewHeader
          title="Backup e ripristino"
          subtitle="Esporta o importa siti, preferenze, notifiche e statistiche in un solo file."
          onBack={() => {
            setBackupNotice(null);
            setArchiveNotice(null);
            setConfirmClearArchive(false);
            setSubView('main');
          }}
        />

        {/* Unified 4-cell Summary Card */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden grid grid-cols-2 sm:grid-cols-4">
          <div className="p-4 border-b border-r sm:border-b-0 border-pal-lilac/50 dark:border-pal-amethyst/20">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">Siti</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {feeds.length}
            </p>
          </div>
          <div className="p-4 border-b sm:border-b-0 sm:border-r border-pal-lilac/50 dark:border-pal-amethyst/20">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">Categorie</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {customCategoriesCount}
            </p>
          </div>
          <div className="p-4 border-r border-pal-lilac/50 dark:border-pal-amethyst/20">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">Letture</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {sessions.length}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">Tag notifiche</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {notificationSettings.tags.length}
            </p>
          </div>
        </div>

        {/* Backup & Archivio offline unified in one card */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden divide-y divide-pal-lilac/55 dark:divide-pal-amethyst/20">
          <div className="p-4 sm:p-5 space-y-3.5">
            <input
              ref={backupFileInputRef}
              type="file"
              accept=".json,.opml,.xml,application/json,text/xml,application/xml"
              onChange={handleFileSelected}
              className="hidden"
              aria-label="Seleziona file di backup FeedMiao o OPML"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Esporta salvataggi</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const res = downloadOpmlFile(feeds);
                  setBackupNotice({ tone: res.ok ? 'ok' : 'error', text: res.message });
                }}
                disabled={feeds.length === 0}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/55 disabled:opacity-50 text-sm font-semibold transition-colors"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Esporta OPML</span>
              </button>

              <button
                type="button"
                onClick={() => backupFileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/55 text-sm font-semibold transition-colors"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Importa file</span>
              </button>
            </div>

            {backupNotice && (
              <div
                role="status"
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed border ${
                  backupNotice.tone === 'ok'
                    ? 'bg-pal-mist dark:bg-pal-dark-bg/75 border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist'
                    : 'bg-pal-royal/12 dark:bg-pal-amethyst/18 border-pal-royal/35 dark:border-pal-lilac/35 text-pal-deep dark:text-pal-mist'
                }`}
              >
                {backupNotice.text}
              </div>
            )}

            <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
              Esporta un backup completo <span className="font-mono">.json</span>, i tuoi siti in formato standard <span className="font-mono">.opml</span> (compatibile con Feedly, Inoreader, NetNewsWire e Reeder) oppure importa un file <span className="font-mono">.json</span> / <span className="font-mono">.opml</span> / <span className="font-mono">.xml</span>.
            </p>
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            <div className="min-w-0">
              <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Archivio articoli offline
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                <span className="font-mono tabular-nums">{articles.length}</span>{' '}
                {articles.length === 1 ? 'articolo in cache' : 'articoli in cache'}
                {archiveBytes > 0 ? ` · circa ${formatBytesIt(archiveBytes)}` : ''}. Usato per lettura rapida e scorrimento offline.
              </p>
            </div>

            {archiveNotice && (
              <div
                role="status"
                className="rounded-xl px-3.5 py-2.5 text-xs leading-relaxed bg-pal-mist dark:bg-pal-dark-bg/75 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist flex items-center justify-between gap-3"
              >
                <span>{archiveNotice}</span>
                <button
                  type="button"
                  onClick={() => {
                    setArchiveNotice(null);
                    onRefreshFeeds();
                  }}
                  disabled={loadingFeeds || feeds.filter((f) => f.enabled).length === 0}
                  className="font-semibold text-pal-royal dark:text-pal-lilac hover:underline whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  Ricarica ora
                </button>
              </div>
            )}

            {articles.length > 0 && (
              <div>
                {confirmClearArchive ? (
                  <div className="space-y-2.5">
                    <p className="text-xs text-pal-deep dark:text-pal-mist">
                      Svuotare la cache degli articoli? Siti, tag, preferiti e statistiche resteranno intatti.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClearArchive();
                          setConfirmClearArchive(false);
                          setArchiveNotice('Archivio svuotato.');
                        }}
                        className="flex-1 py-2 px-3 rounded-xl bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold transition-colors"
                      >
                        Conferma pulizia
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearArchive(false)}
                        className="py-2 px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-medium text-pal-muted dark:text-pal-lilac"
                      >
                        Annulla
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveNotice(null);
                      setConfirmClearArchive(true);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Svuota archivio articoli</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (subView === 'notifications') {
    return (
      <NotificationsView
        onBack={() => setSubView('main')}
        settings={notificationSettings}
        onUpdateSettings={onUpdateNotificationSettings}
        history={notificationHistory}
        onMarkAllRead={onMarkAllNotificationsRead}
        onClearHistory={onClearNotificationHistory}
        onOpenNotification={onOpenNotificationItem}
        availableCategories={availableCategories}
        lastUpdated={lastUpdated}
        loadingFeeds={loadingFeeds}
        onRefreshNow={onRefreshFeeds}
        digestSettings={digestSettings}
        onUpdateDigestSettings={onUpdateDigestSettings}
        onSendDigestNow={onSendDigestNow}
        mutedKeywords={mutedKeywords}
        onUpdateMutedKeywords={onUpdateMutedKeywords}
        groupDuplicates={groupDuplicates}
        onToggleGroupDuplicates={onToggleGroupDuplicates}
      />
    );
  }

  if (subView === 'cloud' && cloudSync) {
    return (
      <CloudSyncView
        onBack={() => setSubView('main')}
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

  if (subView === 'updates') {
    return (
      <AppUpdateView
        onBack={() => setSubView('main')}
        onUpdateStatusChange={(res) => setUpdateCheck(res)}
      />
    );
  }

  if (subView === 'bugReport') {
    return (
      <BugReportView
        onBack={() => setSubView('main')}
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

  if (subView === 'sites') {
    return <>{renderSites(() => setSubView('main'))}</>;
  }

  if (subView === 'telegram') {
    return <>{renderTelegram(() => setSubView('main'))}</>;
  }

  const unreadNotifCount = notificationHistory.filter((n) => !n.read).length;
  const activeSitesCount = feeds.filter((f) => f.enabled).length;
  const usedCategoriesCount = new Set(
    feeds.map((f) => f.category).filter(Boolean)
  ).size;
  const refreshMeta =
    AUTO_REFRESH_OPTIONS.find(
      (o) => o.id === notificationSettings.autoRefreshMinutes
    )?.shortLabel ?? 'Auto 5 min';
  const hasUpdateAvailable =
    updateCheck?.status === 'update-available' && Boolean(updateCheck.release);

  return (
    <section className="max-w-3xl mx-auto space-y-5">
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
            Account, fonti, aspetto e dati
          </p>
          <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
            Opzioni
          </h1>
        </div>
      </div>

      {/* Group 1: Account */}
      {cloudSync && (
        <SettingsGroup title="Account">
          <SettingsRow
            icon={<Cloud className="w-[18px] h-[18px]" />}
            title="Sincronizzazione cloud"
            highlightSubtitle={cloudSync.status === 'error' || Boolean(cloudSync.user && !cloudSync.emailVerified)}
            subtitle={
              cloudSync.user
                ? !cloudSync.emailVerified
                  ? 'Conferma email richiesta'
                  : cloudSync.status === 'error'
                    ? 'Errore di sincronizzazione'
                    : cloudSync.status === 'syncing' || cloudSync.status === 'connecting'
                      ? `Sincronizzazione · ${cloudSync.user.email || 'Account'}`
                      : !cloudSync.autoSyncEnabled
                        ? `In pausa · ${cloudSync.user.email || 'Account'}`
                        : cloudSync.user.email || 'Collegato'
                : 'Sincronizza smartphone, tablet e PC'
            }
            onClick={() => setSubView('cloud')}
          />
        </SettingsGroup>
      )}

      {/* Group 2: Contenuti e notifiche */}
      <SettingsGroup title="Contenuti e notifiche">
        <SettingsRow
          icon={<Rss className="w-[18px] h-[18px]" />}
          title="I miei siti"
          subtitle={
            feeds.length > 0
              ? `${activeSitesCount} ${activeSitesCount === 1 ? 'attivo' : 'attivi'} su ${feeds.length}${
                  usedCategoriesCount > 0
                    ? ` · ${usedCategoriesCount} ${usedCategoriesCount === 1 ? 'categoria' : 'categorie'}`
                    : ''
                }`
              : 'Siti, feed RSS e categorie'
          }
          onClick={() => setSubView('sites')}
        />

        <SettingsRow
          icon={<Send className="w-[18px] h-[18px]" />}
          title="Telegram"
          subtitle={
            telegramChannelCount > 0
              ? `${telegramActiveCount} ${telegramActiveCount === 1 ? 'attivo' : 'attivi'} su ${telegramChannelCount}${
                  telegramTagCount > 0 ? ` · ${telegramTagCount} tag` : ''
                }`
              : 'Canali pubblici, tag e push'
          }
          onClick={() => setSubView('telegram')}
        />

        <SettingsRow
          icon={<Bell className="w-[18px] h-[18px]" />}
          title="Notifiche e aggiornamento"
          showBadge={unreadNotifCount > 0}
          highlightSubtitle={unreadNotifCount > 0}
          subtitle={
            unreadNotifCount > 0
              ? `${unreadNotifCount} ${unreadNotifCount === 1 ? 'nuovo avviso' : 'nuovi avvisi'} · ${refreshMeta}`
              : !notificationSettings.enabled && notificationSettings.tags.length > 0
                ? `${refreshMeta} · Avvisi in pausa`
                : notificationSettings.tags.length > 0
                  ? `${refreshMeta} · ${notificationSettings.tags.length} tag`
                  : `${refreshMeta} · Nessun tag`
          }
          onClick={() => setSubView('notifications')}
        />
      </SettingsGroup>

      {/* Group 3: Aspetto e lettura */}
      <SettingsGroup title="Aspetto e lettura">
        <SettingsRow
          icon={
            theme === 'dark' ? (
              <Moon className="w-[18px] h-[18px]" />
            ) : theme === 'auto' ? (
              <Smartphone className="w-[18px] h-[18px]" />
            ) : (
              <Sun className="w-[18px] h-[18px]" />
            )
          }
          title="Aspetto"
          subtitle={`${designStyle === 'drawer' ? 'Menù a panino' : 'Minimal'} · ${themeLabel} · ${currentPaletteOption.name}`}
          onClick={() => setSubView('appearance')}
        />

        <SettingsRow
          icon={<Type className="w-[18px] h-[18px]" />}
          title="Scrittura e font"
          subtitle={`${currentFontOption.name} · ${currentSizeOption.label}`}
          onClick={() => setSubView('typography')}
        />

        <SettingsRow
          icon={<Volume2 className="w-[18px] h-[18px]" />}
          title="Voce di lettura"
          subtitle={`${activeDeviceVoiceOption.name} · ${formatTtsRate(ttsRate)}`}
          onClick={() => setSubView('voice')}
        />

        <SettingsRow
          icon={<LayoutGrid className="w-[18px] h-[18px]" />}
          title="Widget feed"
          subtitle={`Testo ${getWidgetTextSizeOption(widgetTextSize).label}`}
          onClick={() => setSubView('widget')}
        />
      </SettingsGroup>

      {/* Group 4: Dati e app */}
      <SettingsGroup title="Dati e app">
        <SettingsRow
          icon={<BarChart3 className="w-[18px] h-[18px]" />}
          title="Statistiche di lettura"
          subtitle={
            allTimeSummary.totalSessions > 0 ? (
              <>
                <span className="font-mono tabular-nums">
                  {formatDurationIt(allTimeSummary.totalSeconds)}
                </span>
                <span aria-hidden="true" className="mx-1.5">
                  ·
                </span>
                <span className="font-mono tabular-nums">
                  {allTimeSummary.uniqueArticles}{' '}
                  {allTimeSummary.uniqueArticles === 1 ? 'articolo' : 'articoli'}
                </span>
              </>
            ) : (
              'Tempo di lettura e argomenti'
            )
          }
          onClick={() => setSubView('stats')}
        />

        <SettingsRow
          icon={<HardDriveDownload className="w-[18px] h-[18px]" />}
          title="Backup e ripristino"
          subtitle={
            articles.length > 0 ? (
              <>
                <span className="font-mono tabular-nums">{articles.length}</span>{' '}
                {articles.length === 1 ? 'articolo salvato offline' : 'articoli salvati offline'}
              </>
            ) : (
              'Esporta o importa i tuoi dati'
            )
          }
          onClick={() => {
            setBackupNotice(null);
            setArchiveNotice(null);
            setConfirmClearArchive(false);
            setSubView('backup');
          }}
        />

        <SettingsRow
          icon={<ArrowDownToLine className="w-[18px] h-[18px]" />}
          title="Aggiornamenti app"
          showBadge={hasUpdateAvailable}
          highlightSubtitle={hasUpdateAvailable}
          subtitle={
            hasUpdateAvailable && updateCheck?.release
              ? `Nuova versione v${updateCheck.release.version} disponibile`
              : savedGitHubRepo
                ? `v${installedVersion} · Collegata a GitHub`
                : `v${installedVersion}`
          }
          onClick={() => setSubView('updates')}
        />

        <SettingsRow
          icon={<Bug className="w-[18px] h-[18px]" />}
          title="Segnala un bug"
          subtitle={
            recordedErrorCount > 0 ? (
              <>
                <span className="font-mono tabular-nums">
                  {recordedErrorCount}
                </span>{' '}
                {recordedErrorCount === 1
                  ? 'errore registrato'
                  : 'errori registrati'}
              </>
            ) : (
              'Registro errori e segnalazioni'
            )
          }
          onClick={() => setSubView('bugReport')}
        />
        <SettingsRow
          icon={<ShieldCheck className="w-[18px] h-[18px]" />}
          title="Privacy e dati"
          subtitle="Informativa sulla privacy (IT / EN)"
          onClick={() => {
            window.location.href = '/privacy.html';
          }}
        />
      </SettingsGroup>

      {/* Minimal Version Footer */}
      <footer className="pt-2 pb-2 text-center space-y-1.5">
        <p className="text-xs text-pal-subtle dark:text-pal-lilac/70 font-mono tabular-nums">
          {APP_NAME} · Versione {installedVersion}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px]">
          <a
            href="/privacy.html"
            className="text-pal-royal dark:text-pal-lilac hover:underline"
          >
            Privacy Policy
          </a>
          <a
            href="/delete-account.html"
            className="text-pal-muted dark:text-pal-lilac/80 hover:underline"
          >
            Eliminazione account
          </a>
        </div>
      </footer>
    </section>
  );
}
