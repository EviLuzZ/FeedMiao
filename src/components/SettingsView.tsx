import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bug,
  Check,
  ChevronRight,
  Download,
  HardDriveDownload,
  LayoutGrid,
  Moon,
  Plus,
  RefreshCw,
  Smartphone,
  Sun,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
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
  formatArticleTimeIt,
  formatDurationIt,
  formatRelativeTimeIt,
  getSwatchByIndex,
  sortArticlesByDateDesc,
  type Article,
  type ColorPalette,
  type FeedSource,
  type FontPreset,
  type TextSize,
  type ThemeMode,
} from '../types/feed';
import { APP_ICON_URL, APP_NAME, APP_VERSION } from '../lib/appInfo';
import {
  canPinNativeWidget,
  requestPinNativeWidget,
  syncNativeWidget,
} from '../lib/clientRss';
import {
  readErrorLogs,
  subscribeErrorStore,
} from '../lib/errorLogger';
import { ArticleImage, SourceFavicon } from './ArticleImage';
import { BugReportView } from './BugReportView';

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
  onOpenArticle: (article: Article) => void;
  theme: ThemeMode;
  onSetTheme: (theme: ThemeMode) => void;
  colorPalette: ColorPalette;
  onSetColorPalette: (palette: ColorPalette) => void;
  textSize: TextSize;
  onSetTextSize: (size: TextSize) => void;
  fontPreset: FontPreset;
  onSetFontPreset: (font: FontPreset) => void;
  onOpenFeedView: () => void;
  customCategoriesCount: number;
  onExportBackup: () => { ok: boolean; message: string };
  onImportBackupText: (rawText: string) => { ok: boolean; message: string };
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
  onOpenArticle,
  theme,
  onSetTheme,
  colorPalette,
  onSetColorPalette,
  textSize,
  onSetTextSize,
  fontPreset,
  onSetFontPreset,
  onOpenFeedView,
  customCategoriesCount,
  onExportBackup,
  onImportBackupText,
}: SettingsViewProps) {
  const [subView, setSubView] = useState<
    'main' | 'stats' | 'appearance' | 'typography' | 'widget' | 'backup' | 'bugReport'
  >('main');
  const [range, setRange] = useState<StatsRange>('30d');
  const [confirmReset, setConfirmReset] = useState(false);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [recordedErrorCount, setRecordedErrorCount] = useState<number>(
    () => readErrorLogs().length
  );

  useEffect(() => {
    return subscribeErrorStore(() => {
      setRecordedErrorCount(readErrorLogs().length);
    });
  }, []);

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
      <section className="max-w-3xl mx-auto space-y-6">
        {/* Back button + Header + Range Selector */}
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna alle impostazioni</span>
          </button>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
                Statistiche di lettura
              </h1>
              <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
                Cosa leggi e quanto tempo dedichi ai tuoi siti
              </p>
            </div>

            <div
              role="group"
              aria-label="Intervallo statistiche"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 self-start sm:self-auto"
            >
              {RANGE_OPTIONS.map((opt) => {
                const active = range === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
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
          </div>
        </div>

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
      <section className="max-w-2xl mx-auto space-y-6">
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna alle impostazioni</span>
          </button>

          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
              Aspetto
            </h1>
            <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
              Scegli la modalità chiara o scura e personalizza la palette colori dell’app.
            </p>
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
      <section className="max-w-2xl mx-auto space-y-6">
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna alle impostazioni</span>
          </button>

          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
              Scrittura e font
            </h1>
            <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
              Regola la grandezza del testo e scegli uno stile minimal per la lettura.
            </p>
          </div>
        </div>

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
                    <p className={`text-sm font-semibold leading-tight truncate ${opt.previewClass}`}>
                      {opt.name}
                    </p>
                    <p className={`mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate ${opt.previewClass}`}>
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

  if (subView === 'widget') {
    const canPin = canPinNativeWidget();
    const previewArticles = sortArticlesByDateDesc(articles).slice(0, 4);

    const handlePinWidget = () => {
      syncNativeWidget(articles, feeds);
      const ok = requestPinNativeWidget();
      setPinNotice(
        ok
          ? 'Richiesta inviata: conferma sul popup del dispositivo per aggiungere il widget alla schermata Home.'
          : 'Tieni premuto su uno spazio vuoto della schermata Home, scegli «Widget» e seleziona FeedMiao.'
      );
    };

    return (
      <section className="max-w-2xl mx-auto space-y-6">
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              setPinNotice(null);
              setSubView('main');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna alle impostazioni</span>
          </button>

          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
              Widget feed
            </h1>
            <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
              Tieni le ultime notizie dei tuoi siti sempre visibili sulla schermata Home del dispositivo.
            </p>
          </div>
        </div>

        {/* Interactive Live Preview of the Home Screen Widget (Discover Feed style) */}
        <div className="overflow-hidden rounded-3xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/35 shadow-sm">
          <div className="pastel-ribbon h-1.5 w-full" aria-hidden="true" />

          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={APP_ICON_URL}
                  alt={APP_NAME}
                  width={32}
                  height={32}
                  className="h-8 w-8 rounded-full shadow-xs shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-editorial text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                    {APP_NAME}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac truncate">
                    {articles.length > 0
                      ? `${articles.length} ${articles.length === 1 ? 'articolo' : 'articoli'} pronti`
                      : 'I tuoi ultimi articoli'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onRefreshFeeds}
                disabled={loadingFeeds || feeds.filter((f) => f.enabled).length === 0}
                aria-label="Aggiorna anteprima widget"
                title="Aggiorna feed"
                className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-pal-lilac/40 dark:bg-pal-deep text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/65 dark:hover:bg-pal-royal/60 disabled:opacity-50 transition-colors shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${loadingFeeds ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {previewArticles.length > 0 ? (
              <div className="space-y-2.5">
                {previewArticles.map((art, idx) => {
                  const swatch = getSwatchByIndex(idx);
                  const artTime = formatArticleTimeIt(art.publishedAt);

                  if (idx === 0) {
                    return (
                      <button
                        key={art.articleKey}
                        type="button"
                        onClick={() => onOpenArticle(art)}
                        className={`group w-full overflow-hidden rounded-2xl border text-left transition-colors ${swatch.cardClass}`}
                      >
                        <div className="relative aspect-[16/9] w-full overflow-hidden bg-pal-mist dark:bg-pal-deep">
                          <ArticleImage
                            src={art.imageUrl}
                            alt={art.title}
                            category={art.category}
                            sourceName={art.sourceName}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        </div>
                        <div className="p-3.5">
                          <div className="flex items-center gap-1.5 text-[11px] text-pal-muted dark:text-pal-lilac min-w-0">
                            <SourceFavicon src={art.faviconUrl} name={art.sourceName} />
                            <span className="font-semibold text-pal-deep dark:text-pal-mist truncate">
                              {art.sourceName}
                            </span>
                            {art.category && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="shrink-0">{art.category}</span>
                              </>
                            )}
                            {artTime && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="shrink-0 font-mono tabular-nums text-[10.5px]">
                                  {artTime}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="mt-1.5 font-editorial text-base font-semibold leading-snug text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-lilac line-clamp-2">
                            {art.title}
                          </p>
                          {art.excerpt && (
                            <p className="mt-1 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/90 line-clamp-2">
                              {art.excerpt}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  }

                  return (
                    <button
                      key={art.articleKey}
                      type="button"
                      onClick={() => onOpenArticle(art)}
                      className={`group w-full rounded-2xl border p-3 text-left transition-colors ${swatch.cardClass}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-[11px] text-pal-muted dark:text-pal-lilac min-w-0">
                            <SourceFavicon src={art.faviconUrl} name={art.sourceName} />
                            <span className="font-semibold text-pal-deep dark:text-pal-mist truncate">
                              {art.sourceName}
                            </span>
                            {art.category && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="shrink-0 truncate max-w-[80px]">{art.category}</span>
                              </>
                            )}
                            {artTime && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="shrink-0 font-mono tabular-nums text-[10.5px]">
                                  {artTime}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="mt-1 font-editorial text-[13.5px] font-semibold leading-snug text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-lilac line-clamp-2">
                            {art.title}
                          </p>
                          {art.excerpt && (
                            <p className="mt-1 text-[11.5px] leading-relaxed text-pal-muted dark:text-pal-lilac/90 line-clamp-2">
                              {art.excerpt}
                            </p>
                          )}
                        </div>
                        <div className="relative h-[72px] w-[72px] sm:w-[88px] shrink-0 overflow-hidden rounded-xl bg-pal-mist dark:bg-pal-deep">
                          <ArticleImage
                            src={art.imageUrl}
                            alt={art.title}
                            category={art.category}
                            sourceName={art.sourceName}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl bg-white/80 dark:bg-pal-dark-card/80 border border-pal-lilac/65 dark:border-pal-amethyst/25 px-4 py-6 text-center">
                <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                  Aggiungi almeno un sito nella sezione Siti per popolare subito il widget con i tuoi articoli.
                </p>
              </div>
            )}
          </div>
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
              <li>Trascina il widget dove preferisci e ridimensionalo liberamente: si aggiorna da solo e anche dal tasto aggiorna.</li>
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

    return (
      <section className="max-w-2xl mx-auto space-y-6">
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              setBackupNotice(null);
              setSubView('main');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Torna alle impostazioni</span>
          </button>

          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
              Backup e ripristino
            </h1>
            <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
              Esporta o importa in un solo file tutti i salvataggi dell’app: siti, categorie, aspetto, font e statistiche di lettura.
            </p>
          </div>
        </div>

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
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac">Preferenze</p>
            <p className="mt-1 text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
              {currentPaletteOption.name}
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
              crea un file <span className="font-mono">.json</span> con tutti i siti, le categorie personalizzate, il tema, la palette, il font, la grandezza del testo e le statistiche di lettura.
            </p>
            <p>
              <strong className="font-semibold text-pal-deep dark:text-pal-mist">
                Importa:
              </strong>{' '}
              ripristina un backup completo di {APP_NAME} (<span className="font-mono">.json</span>) oppure un elenco di feed RSS standard (<span className="font-mono">.opml</span> / <span className="font-mono">.xml</span>) senza perdere i siti già salvati.
            </p>
          </div>
        </div>
      </section>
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

  return (
    <section className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
          Impostazioni
        </h1>
        <p className="mt-1 text-sm text-pal-muted dark:text-pal-lilac">
          Preferenze dell’app, aspetto, widget e statistiche.
        </p>
      </div>

      {/* Clickable Settings Sections */}
      <div className="space-y-3">
        {/* Reading Statistics Entry Button */}
        <button
          type="button"
          onClick={() => setSubView('stats')}
          className="w-full rounded-2xl bg-white hover:bg-pal-lilac/18 dark:bg-pal-dark-card dark:hover:bg-pal-deep border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 flex items-center justify-between gap-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Statistiche di lettura
              </p>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                {allTimeSummary.totalSessions > 0 ? (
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
                )}
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-pal-amethyst dark:text-pal-lilac shrink-0" />
        </button>

        {/* Appearance Entry Button */}
        <button
          type="button"
          onClick={() => setSubView('appearance')}
          className="w-full rounded-2xl bg-white hover:bg-pal-lilac/18 dark:bg-pal-dark-card dark:hover:bg-pal-deep border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 flex items-center justify-between gap-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              {theme === 'dark' ? (
                <Moon className="w-5 h-5" />
              ) : theme === 'auto' ? (
                <Smartphone className="w-5 h-5" />
              ) : (
                <Sun className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Aspetto
              </p>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                {themeLabel} · {currentPaletteOption.name}
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-pal-amethyst dark:text-pal-lilac shrink-0" />
        </button>

        {/* Typography Entry Button */}
        <button
          type="button"
          onClick={() => setSubView('typography')}
          className="w-full rounded-2xl bg-white hover:bg-pal-lilac/18 dark:bg-pal-dark-card dark:hover:bg-pal-deep border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 flex items-center justify-between gap-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              <Type className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Scrittura e font
              </p>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                {currentFontOption.name} · {currentSizeOption.label}
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-pal-amethyst dark:text-pal-lilac shrink-0" />
        </button>

        {/* Home Screen Feed Widget Entry Button */}
        <button
          type="button"
          onClick={() => setSubView('widget')}
          className="w-full rounded-2xl bg-white hover:bg-pal-lilac/18 dark:bg-pal-dark-card dark:hover:bg-pal-deep border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 flex items-center justify-between gap-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              <LayoutGrid className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Widget feed
              </p>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                Anteprima e aggiunta rapida alla schermata Home
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-pal-amethyst dark:text-pal-lilac shrink-0" />
        </button>

        {/* Backup & Restore Entry Button */}
        <button
          type="button"
          onClick={() => {
            setBackupNotice(null);
            setSubView('backup');
          }}
          className="w-full rounded-2xl bg-white hover:bg-pal-lilac/18 dark:bg-pal-dark-card dark:hover:bg-pal-deep border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 flex items-center justify-between gap-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              <HardDriveDownload className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Backup e ripristino
              </p>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                Esporta o importa siti, categorie, aspetto e statistiche
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-pal-amethyst dark:text-pal-lilac shrink-0" />
        </button>

        {/* Bug Report & Error Log Entry Button */}
        <button
          type="button"
          onClick={() => setSubView('bugReport')}
          className="w-full rounded-2xl bg-white hover:bg-pal-lilac/18 dark:bg-pal-dark-card dark:hover:bg-pal-deep border border-pal-lilac/85 dark:border-pal-amethyst/30 p-5 flex items-center justify-between gap-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              <Bug className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                Segnala un bug
              </p>
              <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                {recordedErrorCount > 0 ? (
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
                )}
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-pal-amethyst dark:text-pal-lilac shrink-0" />
        </button>
      </div>

      {/* Reading Tracking Privacy Toggle & Reset */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              Registra statistiche di lettura
            </h2>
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

      {/* App Icon, Name & Version Footer */}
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
            Versione {APP_VERSION}
          </p>
        </div>
      </footer>
    </section>
  );
}
