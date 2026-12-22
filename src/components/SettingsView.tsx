import { type ChangeEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  BarChart3,
  Bell,
  Bug,
  Check,
  ChevronRight,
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
  Smartphone,
  Square,
  Sun,
  Trash2,
  Type,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  computeReadingStats,
  type ComputedReadingStats,
  type ReadingSession,
  type StatsRange,
} from '../hooks/useReadingStats';
import { useSpeechPlayer } from '../hooks/useSpeechPlayer';
import {
  formatTtsRate,
  getAiTtsUnavailableReason,
  getTtsVoiceOption,
  listItalianBrowserVoices,
  setAiTtsUnavailableReason,
  TTS_RATE_OPTIONS,
  TTS_VOICE_OPTIONS,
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
import { AppUpdateView } from './AppUpdateView';
import { SourceFavicon } from './ArticleImage';
import { BugReportView } from './BugReportView';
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
  renderSites: (onBack: () => void) => ReactNode;
  renderTelegram: (onBack: () => void) => ReactNode;
  telegramChannelCount: number;
  telegramActiveCount: number;
  telegramTagCount: number;
  initialSubView?: 'main' | 'sites' | 'telegram';
  navigationNonce?: number;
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
      className="w-full rounded-2xl bg-white hover:bg-pal-lilac/18 dark:bg-pal-dark-card dark:hover:bg-pal-deep border border-pal-lilac/85 dark:border-pal-amethyst/30 p-4 sm:p-5 flex items-center justify-between gap-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="relative h-11 w-11 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
          {icon}
          {showBadge && (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-pal-royal dark:bg-pal-lilac ring-2 ring-white dark:ring-pal-dark-card"
            />
          )}
        </div>
        <div className="min-w-0">
          <p className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
            {title}
          </p>
          <p
            className={`mt-0.5 text-xs truncate ${
              highlightSubtitle
                ? 'font-semibold text-pal-royal dark:text-pal-lilac'
                : 'text-pal-muted dark:text-pal-lilac'
            }`}
          >
            {subtitle}
          </p>
        </div>
      </div>
      <ChevronRight className="w-5 h-5 text-pal-amethyst dark:text-pal-lilac shrink-0" />
    </button>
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
        <span>Torna alle impostazioni</span>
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
  renderSites,
  renderTelegram,
  telegramChannelCount,
  telegramActiveCount,
  telegramTagCount,
  initialSubView = 'main',
  navigationNonce = 0,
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
  const [aiUnavailableReason, setAiUnavailableReason] = useState<string | null>(() =>
    getAiTtsUnavailableReason()
  );
  const [deviceVoices, setDeviceVoices] = useState<DeviceVoiceOption[]>(() =>
    listItalianBrowserVoices()
  );

  useEffect(() => {
    setAiUnavailableReason(voicePreview.aiUnavailableReason);
  }, [voicePreview.aiUnavailableReason]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const syncVoices = () => setDeviceVoices(listItalianBrowserVoices());
    syncVoices();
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
      setAiUnavailableReason(getAiTtsUnavailableReason());
      setDeviceVoices(listItalianBrowserVoices());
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
  const currentVoiceOption = getTtsVoiceOption(ttsVoice);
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
      <section className="max-w-3xl md:max-w-5xl mx-auto space-y-6">
        <SubViewHeader
          title="Statistiche di lettura"
          subtitle="Cosa leggi e quanto tempo dedichi ai tuoi siti"
          onBack={() => {
            setConfirmReset(false);
            setSubView('main');
          }}
          rightSlot={
            <div
              role="radiogroup"
              aria-label="Intervallo statistiche"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 self-start sm:self-auto"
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
                        ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg'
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

        {/* 4-Column KPI Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 p-4 sm:p-5">
            <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac">
              Tempo di lettura
            </p>
            <p className="mt-2 font-mono tabular-nums text-xl sm:text-2xl font-semibold text-pal-deep dark:text-pal-mist">
              {stats.totalSeconds > 0 ? formatDurationIt(stats.totalSeconds) : '0 min'}
            </p>
          </div>

          <div className="rounded-2xl bg-pal-lilac/20 dark:bg-pal-deep/80 border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5">
            <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac">
              Articoli letti
            </p>
            <p className="mt-2 font-mono tabular-nums text-xl sm:text-2xl font-semibold text-pal-deep dark:text-pal-mist">
              {stats.uniqueArticles}
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 p-4 sm:p-5">
            <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac">
              Media articolo
            </p>
            <p className="mt-2 font-mono tabular-nums text-xl sm:text-2xl font-semibold text-pal-deep dark:text-pal-mist">
              {stats.avgSecondsPerArticle > 0
                ? formatDurationIt(stats.avgSecondsPerArticle)
                : '—'}
            </p>
          </div>

          <div className="rounded-2xl bg-pal-amethyst/14 dark:bg-pal-royal/30 border border-pal-amethyst/45 dark:border-pal-amethyst/35 p-4 sm:p-5">
            <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac">
              Più letta
            </p>
            <p className="mt-2 font-editorial text-lg sm:text-xl font-semibold text-pal-royal dark:text-pal-mist truncate">
              {stats.topCategory || '—'}
            </p>
          </div>
        </div>

        {/* Visual Charts: Always visible (clean zero baseline before first read) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Chart 1: 7-Day Reading Duration Bar + Trend Line Chart */}
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
                Andamento 7 giorni
              </h2>
              <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac">
                {stats.activeDays}{' '}
                {stats.activeDays === 1 ? 'giorno attivo' : 'giorni attivi'}
              </span>
            </div>

            <div className="mt-5 flex gap-2.5 items-stretch">
              {/* Y-axis scale labels */}
              <div
                aria-hidden="true"
                className="flex flex-col justify-between pb-6 pt-3 text-[10px] font-mono tabular-nums text-pal-subtle dark:text-pal-amethyst text-right w-7 shrink-0"
              >
                <span>{Math.max(1, Math.round(maxDailySeconds / 60))}m</span>
                <span>{Math.max(1, Math.round(maxDailySeconds / 120))}m</span>
                <span>0m</span>
              </div>

              {/* Plot Area */}
              <div className="relative flex-1 min-w-0">
                {/* Horizontal gridlines */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-3 bottom-6 flex flex-col justify-between"
                >
                  <div className="border-t border-dashed border-pal-lilac/55 dark:border-pal-amethyst/20" />
                  <div className="border-t border-dashed border-pal-lilac/55 dark:border-pal-amethyst/20" />
                  <div className="border-t border-pal-lilac/75 dark:border-pal-amethyst/30" />
                </div>

                {/* SVG Trend Line Overlay */}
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

                {/* Bars + Day Labels */}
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
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
                Categorie lette
              </h2>
              <span className="text-xs text-pal-muted dark:text-pal-lilac">
                Per tempo speso
              </span>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row items-center gap-5">
              <div className="relative w-36 h-36 shrink-0">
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
                <div className="w-full flex-1 space-y-2.5 min-w-0">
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

        {stats.totalSessions > 0 && (
          <div className="space-y-6">
            {/* Top Read Sites */}
            {stats.bySource.length > 0 && (
              <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 p-5 sm:p-6">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
                    Siti più letti
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac">
                    {stats.bySource.length}{' '}
                    {stats.bySource.length === 1 ? 'fonte' : 'fonti'}
                  </span>
                </div>

                <div className="mt-4 divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/20">
                  {stats.bySource.slice(0, 6).map((src) => (
                    <div
                      key={src.feedId || src.sourceName}
                      className="py-3 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <SourceFavicon
                          src={feedFaviconById.get(src.feedId) || ''}
                          name={src.sourceName}
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                            {src.sourceName}
                          </p>
                          <p className="text-xs text-pal-muted dark:text-pal-lilac">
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

            {/* Recent Readings */}
            {stats.recentSessions.length > 0 && (
              <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 p-5 sm:p-6">
                <h2 className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
                  Letture recenti
                </h2>
                <div className="mt-3 divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/20">
                  {stats.recentSessions.slice(0, 5).map((item) => (
                    <div key={item.id} className="py-3 space-y-1">
                      <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist line-clamp-2 leading-snug">
                        {item.title}
                      </p>
                      <p className="text-xs text-pal-muted dark:text-pal-lilac">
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

        {/* Reading Tracking Privacy Toggle & Reset */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Registra statistiche di lettura
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Salva tempi e argomenti letti solo in locale su questo dispositivo.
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
      { id: 'auto', label: 'Automatico', icon: Smartphone },
    ];

    return (
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-6">
        <SubViewHeader
          title="Aspetto"
          subtitle="Scegli la modalità chiara o scura e personalizza la palette colori dell’app."
          onBack={() => setSubView('main')}
        />

        {/* Graphic Style Card (Classica / Minimal editoriale) */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3.5">
          <div>
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              Stile grafica
            </h2>
            <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
              Attiva la nuova veste editoriale minimal per provarla subito, oppure torna alla classica in qualsiasi momento.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Stile grafico dell'app"
            className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25"
          >
            <button
              type="button"
              role="radio"
              aria-checked={designStyle === 'classic'}
              onClick={() => onSetDesignStyle('classic')}
              className={`inline-flex items-center justify-center min-h-[42px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                designStyle === 'classic'
                  ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                  : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
              }`}
            >
              Classica
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={designStyle === 'minimal'}
              onClick={() => onSetDesignStyle('minimal')}
              className={`inline-flex items-center justify-center min-h-[42px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                designStyle === 'minimal'
                  ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                  : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
              }`}
            >
              Minimal editoriale
            </button>
          </div>
        </div>

        {/* Enclosed Theme Mode Card (Chiaro / Scuro / Automatico) */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3.5">
          <div>
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              Tema
            </h2>
            <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
              Scegli manualmente o segui automaticamente le impostazioni del dispositivo.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Tema dell'interfaccia"
            className="grid grid-cols-3 gap-2 p-1.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25"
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
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg shadow-xs'
                      : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Color Palettes Card */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3.5">
          <div>
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              Palette colori
            </h2>
            <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
              Scegli la combinazione cromatica per l’interfaccia, le card e i grafici.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Palette colori"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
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
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-pal-royal/10 dark:bg-pal-amethyst/20 border-pal-royal dark:border-pal-lilac'
                      : 'bg-pal-mist/75 dark:bg-pal-dark-bg/55 border-pal-lilac/80 dark:border-pal-amethyst/25 hover:bg-pal-lilac/22 dark:hover:bg-pal-deep'
                  }`}
                >
                  <div className="min-w-0 space-y-2 flex-1">
                    {/* 5-shade miniature palette strip */}
                    <div
                      aria-hidden="true"
                      className="flex h-3 w-24 rounded-md overflow-hidden border border-black/10 dark:border-white/10"
                    >
                      {opt.swatches.map((hex, i) => (
                        <span
                          key={i}
                          style={{ backgroundColor: hex }}
                          className="flex-1 h-full"
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <p className="font-editorial text-sm font-semibold leading-tight text-pal-deep dark:text-pal-mist truncate">
                        {opt.name}
                      </p>
                      <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                        {opt.subtitle}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`flex items-center justify-center h-6 w-6 rounded-full shrink-0 transition-colors ${
                      active
                        ? 'bg-pal-royal text-pal-mist dark:bg-pal-lilac dark:text-pal-dark-bg'
                        : 'border border-pal-lilac dark:border-pal-amethyst/45'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  if (subView === 'typography') {
    return (
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-6">
        <SubViewHeader
          title="Scrittura e font"
          subtitle="Regola la grandezza del testo e scegli uno stile minimal per la lettura."
          onBack={() => setSubView('main')}
        />

        {/* Live Reading Preview */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-2">
          <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
            Anteprima lettura
          </p>
          <p className="font-editorial text-lg font-semibold leading-snug text-pal-deep dark:text-pal-mist">
            Le notizie del giorno, chiare e senza distrazioni.
          </p>
          <p className="text-sm leading-relaxed text-pal-muted dark:text-pal-lilac">
            Così appariranno i titoli e il testo degli articoli nel tuo feed personale.
          </p>
        </div>

        {/* Text Size Stepper & Direct Presets */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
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
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-40 transition-colors shrink-0"
            >
              A−
            </button>

            <div
              role="group"
              aria-label="Dimensione del testo"
              className="grid grid-cols-4 gap-1.5 flex-1 min-w-0"
            >
              {TEXT_SIZE_OPTIONS.map((opt) => {
                const active = textSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSetTextSize(opt.id)}
                    className={`min-h-[44px] px-1.5 rounded-xl border text-xs font-semibold transition-colors truncate ${
                      active
                        ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                        : 'bg-pal-mist dark:bg-pal-dark-bg/60 border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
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
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-40 transition-colors shrink-0"
            >
              A+
            </button>
          </div>
        </div>

        {/* Minimal Font Presets */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3">
          <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
            Carattere
          </h2>

          <div
            role="radiogroup"
            aria-label="Stile del font"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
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
                  className={`flex items-center justify-between gap-3 p-3.5 min-h-[56px] rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-pal-royal/10 dark:bg-pal-amethyst/22 border-pal-royal dark:border-pal-lilac text-pal-deep dark:text-pal-mist'
                      : 'bg-pal-mist/80 dark:bg-pal-dark-bg/55 border-pal-lilac/80 dark:border-pal-amethyst/28 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-deep'
                  }`}
                >
                  <div className="min-w-0">
                    <p className={`text-base font-semibold leading-tight truncate ${opt.previewClass}`}>
                      {opt.name}
                    </p>
                    <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                      {opt.subtitle}
                    </p>
                  </div>
                  <div
                    className={`flex items-center justify-center h-6 w-6 rounded-full shrink-0 transition-colors ${
                      active
                        ? 'bg-pal-royal text-pal-mist dark:bg-pal-lilac dark:text-pal-dark-bg'
                        : 'border border-pal-lilac dark:border-pal-amethyst/45'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                  </div>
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
    const isDeviceFallbackActive = Boolean(aiUnavailableReason);
    const selectedDeviceUri = displayedDeviceVoices.some((v) => v.uri === ttsDeviceVoiceUri)
      ? ttsDeviceVoiceUri
      : displayedDeviceVoices[0].uri;

    const handleToggleSample = (voiceId: TtsVoiceId) => {
      const target = getTtsVoiceOption(voiceId);
      const isSameActive =
        voicePreview.activeKey === voiceId &&
        (voicePreview.status === 'playing' || voicePreview.status === 'loading');
      if (isSameActive) {
        voicePreview.stop();
        return;
      }
      void voicePreview.play(target.sampleText, { voice: voiceId, key: voiceId });
    };

    const handleToggleDeviceSample = (dv: DeviceVoiceOption) => {
      const sampleKey = dv.uri || 'device-default';
      const isSameActive =
        voicePreview.activeKey === sampleKey &&
        (voicePreview.status === 'playing' || voicePreview.status === 'loading');
      if (isSameActive) {
        voicePreview.stop();
        return;
      }
      void voicePreview.play(
        'Ciao, questa è la voce italiana integrata sul tuo dispositivo per leggere gli articoli.',
        {
          preferDevice: true,
          deviceVoiceUri: dv.uri,
          key: sampleKey,
        }
      );
    };

    const handleRetryAiVoices = () => {
      voicePreview.stop();
      setAiTtsUnavailableReason(null);
      setAiUnavailableReason(null);
    };

    return (
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-6">
        <SubViewHeader
          title="Voce di lettura"
          subtitle={
            isDeviceFallbackActive
              ? 'Voci AI non disponibili al momento: è attiva la voce italiana del dispositivo.'
              : 'Scegli la voce AI per ascoltare gli articoli di Feed e Telegram e imposta la velocità preferita.'
          }
          onBack={() => {
            voicePreview.stop();
            setSubView('main');
          }}
        />

        {isDeviceFallbackActive && (
          <div
            role="status"
            className="rounded-2xl bg-pal-royal/8 dark:bg-pal-amethyst/16 border border-pal-royal/30 dark:border-pal-lilac/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
              {aiUnavailableReason} Per evitare voci identiche, qui sotto trovi solo{' '}
              {displayedDeviceVoices.length === 1
                ? 'l’unica voce italiana disponibile sul dispositivo.'
                : `le ${displayedDeviceVoices.length} voci italiane distinte installate sul dispositivo.`}
            </p>
            <button
              type="button"
              onClick={handleRetryAiVoices}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/85 dark:border-pal-amethyst/35 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/25 dark:hover:bg-pal-deep transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Riprova voci AI</span>
            </button>
          </div>
        )}

        {/* Selected Voice List with Inline Sample Preview */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                {isDeviceFallbackActive ? 'Voce del dispositivo' : 'Voce narrante AI'}
              </h2>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
                {isDeviceFallbackActive
                  ? displayedDeviceVoices.length === 1
                    ? 'Premi play per ascoltare un’anteprima della voce disponibile.'
                    : 'Tocca una voce per selezionarla o premi play per ascoltare un’anteprima.'
                  : 'Tocca una voce per selezionarla o premi play per ascoltare un’anteprima.'}
              </p>
            </div>
          </div>

          {isDeviceFallbackActive ? (
            <div
              role="radiogroup"
              aria-label="Voce italiana del dispositivo"
              className="space-y-2.5"
            >
              {displayedDeviceVoices.map((dv) => {
                const sampleKey = dv.uri || 'device-default';
                const active = selectedDeviceUri === dv.uri;
                const isPlayingSample =
                  voicePreview.activeKey === sampleKey && voicePreview.status === 'playing';
                return (
                  <div
                    key={sampleKey}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                      active
                        ? 'bg-pal-royal/10 dark:bg-pal-amethyst/22 border-pal-royal dark:border-pal-lilac'
                        : 'bg-pal-mist/80 dark:bg-pal-dark-bg/55 border-pal-lilac/80 dark:border-pal-amethyst/28 hover:bg-pal-lilac/25 dark:hover:bg-pal-deep'
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onSetTtsDeviceVoiceUri(dv.uri)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac rounded-lg"
                    >
                      <div
                        className={`flex items-center justify-center h-6 w-6 rounded-full shrink-0 transition-colors ${
                          active
                            ? 'bg-pal-royal text-pal-mist dark:bg-pal-lilac dark:text-pal-dark-bg'
                            : 'border border-pal-lilac dark:border-pal-amethyst/45'
                        }`}
                      >
                        {active && <Check className="w-3.5 h-3.5" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                          {dv.name}
                          <span className="ml-2 text-xs font-medium text-pal-muted dark:text-pal-lilac">
                            {dv.lang}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac line-clamp-2">
                          Voce integrata del dispositivo, funziona anche offline.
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
                      className={`inline-flex items-center justify-center h-9 px-3 rounded-xl text-xs font-semibold gap-1.5 shrink-0 transition-colors ${
                        isPlayingSample
                          ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg'
                          : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                      }`}
                    >
                      {isPlayingSample ? (
                        <Square className="w-3 h-3 fill-current" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                      <span className="hidden sm:inline">
                        {isPlayingSample ? 'Ferma' : 'Prova'}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              role="radiogroup"
              aria-label="Voce di lettura AI"
              className="space-y-2.5"
            >
              {TTS_VOICE_OPTIONS.map((opt) => {
                const active = ttsVoice === opt.id;
                const isLoadingSample =
                  voicePreview.activeKey === opt.id && voicePreview.status === 'loading';
                const isPlayingSample =
                  voicePreview.activeKey === opt.id && voicePreview.status === 'playing';
                return (
                  <div
                    key={opt.id}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                      active
                        ? 'bg-pal-royal/10 dark:bg-pal-amethyst/22 border-pal-royal dark:border-pal-lilac'
                        : 'bg-pal-mist/80 dark:bg-pal-dark-bg/55 border-pal-lilac/80 dark:border-pal-amethyst/28 hover:bg-pal-lilac/25 dark:hover:bg-pal-deep'
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onSetTtsVoice(opt.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac rounded-lg"
                    >
                      <div
                        className={`flex items-center justify-center h-6 w-6 rounded-full shrink-0 transition-colors ${
                          active
                            ? 'bg-pal-royal text-pal-mist dark:bg-pal-lilac dark:text-pal-dark-bg'
                            : 'border border-pal-lilac dark:border-pal-amethyst/45'
                        }`}
                      >
                        {active && <Check className="w-3.5 h-3.5" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                          {opt.name}
                          <span className="ml-2 text-xs font-medium text-pal-muted dark:text-pal-lilac">
                            {opt.tone}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac line-clamp-2">
                          {opt.description}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleSample(opt.id)}
                      aria-label={
                        isPlayingSample
                          ? `Ferma anteprima di ${opt.name}`
                          : `Ascolta anteprima di ${opt.name}`
                      }
                      className={`inline-flex items-center justify-center h-9 px-3 rounded-xl text-xs font-semibold gap-1.5 shrink-0 transition-colors ${
                        isPlayingSample || isLoadingSample
                          ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg'
                          : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                      }`}
                    >
                      {isLoadingSample ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isPlayingSample ? (
                        <Square className="w-3 h-3 fill-current" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                      <span className="hidden sm:inline">
                        {isLoadingSample ? 'Carico…' : isPlayingSample ? 'Ferma' : 'Prova'}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {voicePreview.status === 'error' && voicePreview.errorMessage && (
            <p
              role="status"
              className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 px-3.5 py-2.5 text-xs text-pal-deep dark:text-pal-mist"
            >
              {voicePreview.errorMessage}
            </p>
          )}
          {!isDeviceFallbackActive &&
            voicePreview.source === 'device' &&
            voicePreview.status === 'playing' && (
              <p
                role="status"
                className="rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 px-3.5 py-2.5 text-xs text-pal-muted dark:text-pal-lilac"
              >
                Voce AI non raggiungibile: anteprima riprodotta con la voce integrata del dispositivo.
              </p>
            )}
        </div>

        {/* Default Reading Speed */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Velocità predefinita
              </h2>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
                Puoi cambiarla in qualsiasi momento anche dentro il lettore dell’articolo.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-pal-royal dark:text-pal-lilac shrink-0">
              {formatTtsRate(ttsRate)}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Velocità di lettura predefinita"
            className="grid grid-cols-5 gap-1.5"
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
                  className={`min-h-[42px] px-1 rounded-xl border text-xs font-mono tabular-nums font-semibold transition-colors ${
                    active
                      ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                      : 'bg-pal-mist dark:bg-pal-dark-bg/60 border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                  }`}
                >
                  {formatTtsRate(rateOpt)}
                </button>
              );
            })}
          </div>
        </div>

        <p className="px-1 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
          {isDeviceFallbackActive
            ? 'Quando i crediti del servizio vocale AI torneranno attivi, potrai premere «Riprova voci AI» per riabilitare le 5 voci neurali.'
            : 'La voce AI richiede una connessione internet attiva. Se sei offline o il servizio non è disponibile, l’app passa alla voce integrata del dispositivo.'}
        </p>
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
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-6">
        <SubViewHeader
          title="Widget feed"
          subtitle="Regola la grandezza della scrittura nel widget e aggiungilo alla schermata Home."
          onBack={() => {
            setPinNotice(null);
            setSubView('main');
          }}
        />

        {/* Widget Font Size Controls */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Dimensione scrittura
              </h2>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac">
                Ingrandisci o rimpicciolisci il testo mostrato sulle schede del widget.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-pal-muted dark:text-pal-lilac shrink-0">
              {currentWidgetSizeOption.titleSp} pt
            </span>
          </div>

          <div className="rounded-xl bg-pal-mist/85 dark:bg-pal-dark-bg/70 border border-pal-lilac/70 dark:border-pal-amethyst/25 px-4 py-3.5">
            <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
              Esempio titolo
            </p>
            <p
              className={`mt-1 font-editorial font-semibold leading-snug text-pal-deep dark:text-pal-mist ${currentWidgetSizeOption.previewClass}`}
            >
              Così appariranno i titoli nel widget.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stepWidgetSize(-1)}
              disabled={currentWidgetSizeIndex === 0}
              aria-label="Rimpicciolisci scrittura del widget"
              title="Rimpicciolisci scrittura"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-40 transition-colors shrink-0"
            >
              A−
            </button>

            <div
              role="radiogroup"
              aria-label="Dimensione della scrittura del widget"
              className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 flex-1 min-w-0"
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
                    className={`min-h-[44px] px-1.5 rounded-xl border text-xs font-semibold transition-colors truncate ${
                      active
                        ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                        : 'bg-pal-mist dark:bg-pal-dark-bg/60 border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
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
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-pal-mist dark:bg-pal-dark-bg/70 border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-40 transition-colors shrink-0"
            >
              A+
            </button>
          </div>

          <p className="text-[11px] leading-relaxed text-pal-muted dark:text-pal-lilac">
            La modifica viene applicata subito al widget sulla schermata Home.
          </p>
        </div>

        {/* One-tap Android Pin + Instructions */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-4">
          {canPin && (
            <button
              type="button"
              onClick={handlePinWidget}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors"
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

          <div className="space-y-2">
            <h2 className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
              Come aggiungerlo su Android / Tablet
            </h2>
            <ol className="space-y-1.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac list-decimal list-inside">
              <li>Tieni premuto su uno spazio vuoto della schermata Home.</li>
              <li>Tocca «Widget» e cerca «{APP_NAME}» nell’elenco.</li>
              <li>Trascina il widget dove preferisci e ridimensionalo liberamente: carica gli articoli in continuo scorrendo verso il basso e mostra lo stesso indicatore di aggiornamento dei feed.</li>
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
      <section className="max-w-2xl md:max-w-3xl mx-auto space-y-6">
        <SubViewHeader
          title="Backup e ripristino"
          subtitle="Esporta o importa in un solo file siti, categorie, aspetto, font, notifiche e statistiche di lettura."
          onBack={() => {
            setBackupNotice(null);
            setArchiveNotice(null);
            setConfirmClearArchive(false);
            setSubView('main');
          }}
        />

        {/* Saved Data Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4">
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Siti salvati</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {feeds.length}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4">
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Categorie create</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {customCategoriesCount}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4">
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Letture salvate</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {sessions.length}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4">
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Tag notifiche</p>
            <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {notificationSettings.tags.length}
            </p>
          </div>
        </div>

        {/* Export & Import Controls */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-4">
          <input
            ref={backupFileInputRef}
            type="file"
            accept=".json,.opml,.xml,application/json,text/xml,application/xml"
            onChange={handleFileSelected}
            className="hidden"
            aria-label="Seleziona file di backup FeedMiao o OPML"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Esporta salvataggi</span>
            </button>

            <button
              type="button"
              onClick={() => backupFileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/85 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/55 text-sm font-semibold transition-colors"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Importa salvataggi</span>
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

          <div className="pt-1 space-y-1.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
            <p>
              <strong className="font-semibold text-pal-deep dark:text-pal-mist">
                Esporta:
              </strong>{' '}
              crea un file <span className="font-mono">.json</span> con siti, categorie personalizzate, tema, palette, font, tag notifiche, aggiornamento automatico, repository GitHub e statistiche di lettura.
            </p>
            <p>
              <strong className="font-semibold text-pal-deep dark:text-pal-mist">
                Importa:
              </strong>{' '}
              ripristina un backup completo di {APP_NAME} (<span className="font-mono">.json</span>) oppure un elenco di feed RSS standard (<span className="font-mono">.opml</span> / <span className="font-mono">.xml</span>) senza perdere i siti già salvati.
            </p>
          </div>
        </div>

        {/* Local Article Archive Management */}
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Archivio articoli offline
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                <span className="font-mono tabular-nums">{articles.length}</span>{' '}
                {articles.length === 1 ? 'articolo in cache' : 'articoli in cache'}
                {archiveBytes > 0 ? ` · circa ${formatBytesIt(archiveBytes)}` : ''}.
                Usato per lo scorrimento infinito e la lettura rapida.
              </p>
            </div>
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
            <div className="pt-1">
              {confirmClearArchive ? (
                <div className="space-y-2.5">
                  <p className="text-xs text-pal-deep dark:text-pal-mist">
                    Vuoi svuotare la cache degli articoli del feed? I tuoi siti, tag, preferiti salvati e statistiche resteranno intatti.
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
    <section className="max-w-2xl md:max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
          Impostazioni
        </h1>
        <p className="mt-1 text-sm text-pal-muted dark:text-pal-lilac">
          Gestisci i tuoi siti e personalizza lettura, notifiche, backup e aggiornamenti.
        </p>
      </div>

      {/* Prominent top section: I miei siti & Telegram */}
      <div className="space-y-2.5">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-pal-muted dark:text-pal-lilac">
          Fonti e contenuti
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <SettingsRow
            icon={<Rss className="w-5 h-5" />}
            title="I miei siti"
            subtitle={
              feeds.length > 0
                ? `${activeSitesCount} ${activeSitesCount === 1 ? 'sito attivo' : 'siti attivi'} su ${feeds.length}${
                    usedCategoriesCount > 0
                      ? ` · ${usedCategoriesCount} ${usedCategoriesCount === 1 ? 'categoria' : 'categorie'}`
                      : ''
                  }`
                : 'Aggiungi siti, feed RSS e organizza le categorie'
            }
            onClick={() => setSubView('sites')}
          />

          <SettingsRow
            icon={<Send className="w-5 h-5" />}
            title="Telegram"
            subtitle={
              telegramChannelCount > 0
                ? `${telegramActiveCount} ${telegramActiveCount === 1 ? 'attivo' : 'attivi'} su ${telegramChannelCount}${
                    telegramTagCount > 0 ? ` · ${telegramTagCount} tag` : ''
                  } · ${notificationSettings.telegramPushEnabled !== false ? 'Push attive' : 'Push in pausa'}`
                : 'Canali pubblici, tag e notifiche push'
            }
            onClick={() => setSubView('telegram')}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
      {/* Group 1: Lettura e aspetto */}
      <div className="space-y-2.5">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-pal-muted dark:text-pal-lilac">
          Lettura e aspetto
        </h2>

        <SettingsRow
          icon={
            theme === 'dark' ? (
              <Moon className="w-5 h-5" />
            ) : theme === 'auto' ? (
              <Smartphone className="w-5 h-5" />
            ) : (
              <Sun className="w-5 h-5" />
            )
          }
          title="Aspetto"
          subtitle={`${designStyle === 'minimal' ? 'Minimal' : 'Classica'} · ${themeLabel} · ${currentPaletteOption.name}`}
          onClick={() => setSubView('appearance')}
        />

        <SettingsRow
          icon={<Type className="w-5 h-5" />}
          title="Scrittura e font"
          subtitle={`${currentFontOption.name} · ${currentSizeOption.label}`}
          onClick={() => setSubView('typography')}
        />

        <SettingsRow
          icon={<Volume2 className="w-5 h-5" />}
          title="Voce di lettura"
          subtitle={
            aiUnavailableReason
              ? `${activeDeviceVoiceOption.name} · ${formatTtsRate(ttsRate)}`
              : `${currentVoiceOption.name} · ${currentVoiceOption.tone} · ${formatTtsRate(ttsRate)}`
          }
          onClick={() => setSubView('voice')}
        />

        <SettingsRow
          icon={<Bell className="w-5 h-5" />}
          title="Notifiche e aggiornamento"
          showBadge={unreadNotifCount > 0}
          highlightSubtitle={unreadNotifCount > 0}
          subtitle={
            unreadNotifCount > 0
              ? `${unreadNotifCount} ${unreadNotifCount === 1 ? 'nuovo avviso' : 'nuovi avvisi'} · ${refreshMeta}`
              : !notificationSettings.enabled && notificationSettings.tags.length > 0
                ? `${refreshMeta} · Avvisi in pausa`
                : notificationSettings.tags.length > 0
                  ? `${refreshMeta} · ${notificationSettings.tags.length} ${notificationSettings.tags.length === 1 ? 'tag seguito' : 'tag seguiti'}`
                  : `${refreshMeta} · Scegli tag da seguire`
          }
          onClick={() => setSubView('notifications')}
        />

        <SettingsRow
          icon={<LayoutGrid className="w-5 h-5" />}
          title="Widget feed"
          subtitle={`Scrittura: ${getWidgetTextSizeOption(widgetTextSize).label} · Aggiunta alla Home`}
          onClick={() => setSubView('widget')}
        />
      </div>

      <div className="space-y-6">
      {/* Group 2: Dati e attività */}
      <div className="space-y-2.5">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-pal-muted dark:text-pal-lilac">
          Dati e attività
        </h2>

        <SettingsRow
          icon={<BarChart3 className="w-5 h-5" />}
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
              'Grafici, argomenti preferiti e tempo di lettura'
            )
          }
          onClick={() => setSubView('stats')}
        />

        <SettingsRow
          icon={<HardDriveDownload className="w-5 h-5" />}
          title="Backup e ripristino"
          subtitle={
            articles.length > 0
              ? `Esporta dati · ${articles.length} ${articles.length === 1 ? 'articolo in archivio' : 'articoli in archivio'}`
              : 'Esporta o importa siti, preferenze, tag e statistiche'
          }
          onClick={() => {
            setBackupNotice(null);
            setArchiveNotice(null);
            setConfirmClearArchive(false);
            setSubView('backup');
          }}
        />
      </div>

      {/* Group 3: Sistema */}
      <div className="space-y-2.5">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-pal-muted dark:text-pal-lilac">
          Sistema
        </h2>

        <SettingsRow
          icon={<ArrowDownToLine className="w-5 h-5" />}
          title="Aggiornamenti app"
          showBadge={hasUpdateAvailable}
          highlightSubtitle={hasUpdateAvailable}
          subtitle={
            hasUpdateAvailable && updateCheck?.release
              ? `Nuova versione v${updateCheck.release.version} disponibile su GitHub`
              : savedGitHubRepo
                ? `Versione ${installedVersion} · Collegata a GitHub`
                : `Versione ${installedVersion} · Collega GitHub per aggiornare`
          }
          onClick={() => setSubView('updates')}
        />

        <SettingsRow
          icon={<Bug className="w-5 h-5" />}
          title="Segnala un bug"
          subtitle={
            recordedErrorCount > 0 ? (
              <>
                <span className="font-mono tabular-nums">
                  {recordedErrorCount}
                </span>{' '}
                {recordedErrorCount === 1
                  ? 'errore registrato'
                  : 'errori registrati'}{' '}
                · Invia segnalazione
              </>
            ) : (
              'Segnala un problema e consulta il registro errori'
            )
          }
          onClick={() => setSubView('bugReport')}
        />
      </div>
      </div>
      </div>

      {/* App Icon, Name & Effective Installed Version Footer */}
      <footer className="pt-4 pb-2 flex flex-col items-center justify-center gap-2 text-center">
        <img
          src={APP_ICON_URL}
          alt={APP_NAME}
          width={44}
          height={44}
          className="h-11 w-11 rounded-xl shadow-xs select-none"
        />
        <div className="space-y-0.5">
          <p className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist">
            {APP_NAME}
          </p>
          <p className="font-mono tabular-nums text-xs text-pal-muted dark:text-pal-lilac">
            Versione {installedVersion}
          </p>
        </div>
      </footer>
    </section>
  );
}
