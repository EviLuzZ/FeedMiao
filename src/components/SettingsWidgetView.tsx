import {activePersonalPalette,usePersonalPalettes,widgetPalettePreview} from '../lib/customPalettes';
import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Tag,
  Volume2,
} from 'lucide-react';
import { APP_NAME } from '../lib/appInfo';
import { isYouTubeFeed } from '../lib/youtube';
import {
  formatRelativeTimeIt,
  type Article,
  type FeedSource,
} from '../types/feed';
import {
  ALL_WIDGET_QUICK_ACTION_IDS,
  WIDGET_LAYOUT_OPTIONS,
  WIDGET_MAX_ARTICLES_OPTIONS,
  WIDGET_QUICK_ACTIONS,
  WIDGET_TEXT_SIZE_OPTIONS,
  WIDGET_THEME_OPTIONS,
  filterArticlesForWidget,
  getVisibleQuickActions,
  getWidgetTextSizeOption,
  moveWidgetQuickAction,
  readWidgetConfig,
  toggleWidgetQuickAction,
  writeWidgetConfig,
  type WidgetConfig,
  type WidgetLayoutSize,
  type WidgetQuickActionId,
  type WidgetTextSize,
} from '../lib/widgetSettings';
import {
  canPinNativeWidget,
  requestPinNativeWidget,
  syncNativeWidget,
  syncNativeWidgetConfig,
  syncNativeWidgetTextSize,
} from '../lib/clientRss';
import { AppIcon } from './FeedMiaoLogo';

interface SettingsWidgetViewProps {
  articles: Article[];
  feeds: FeedSource[];
  readKeySet?: ReadonlySet<string>;
  savedKeySet?: ReadonlySet<string>;
  lastUpdated?: Date | null;
  resolvedAppTheme?: 'light' | 'dark';
  amoledMode?: boolean;
  onWidgetTextSizeChange?: (size: WidgetTextSize) => void;
  onBack: () => void;
  header: React.ReactNode;
}



export function renderWidgetQuickActionIcon(
  id: WidgetQuickActionId,
  className = 'w-4 h-4'
): React.ReactNode {
  switch (id) {
    case 'refresh':
      return <RefreshCw className={className} strokeWidth={1.85} />;
    case 'search':
      return <Search className={className} strokeWidth={1.85} />;
    case 'saved':
      return <Bookmark className={className} strokeWidth={1.85} />;
    case 'notifications':
      return <Bell className={className} strokeWidth={1.85} />;
    case 'amazon':
      return <Tag className={className} strokeWidth={1.85} />;
    case 'sources':
      return <SlidersHorizontal className={className} strokeWidth={1.85} />;
    case 'tts':
      return <Volume2 className={className} strokeWidth={1.85} />;
    case 'open_app':
    default:
      return <ExternalLink className={className} strokeWidth={1.85} />;
  }
}

export function SettingsWidgetView({
  articles,
  feeds,
  readKeySet,
  savedKeySet,
  lastUpdated,
  resolvedAppTheme = 'light',
  amoledMode = false,
  onWidgetTextSizeChange,
  header,
}: SettingsWidgetViewProps) {
  const [config, setConfig] = useState<WidgetConfig>(() => readWidgetConfig('default'));
  const [previewSize, setPreviewSize] = useState<WidgetLayoutSize>(() =>
    config.layout === 'auto' ? '4x2' : config.layout
  );
  const [sourcesExpanded, setSourcesExpanded] = useState(false);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [previewSavedKeys, setPreviewSavedKeys] = useState<Set<string>>(() => new Set());
  const [previewReadKeys, setPreviewReadKeys] = useState<Set<string>>(() => new Set());

  const canPin = canPinNativeWidget();
  const rssFeeds = useMemo(() => feeds.filter((f) => !isYouTubeFeed(f)), [feeds]);
  const enabledFeedNames = useMemo(() => {
    const names = new Set<string>();
    for (const f of rssFeeds) {
      if (f.enabled && f.name.trim()) names.add(f.name.trim());
    }
    for (const a of articles) {
      if (a.sourceName.trim()) names.add(a.sourceName.trim());
    }
    return Array.from(names);
  }, [rssFeeds, articles]);

  const updateConfig = (patch: Partial<WidgetConfig>) => {
    const next = writeWidgetConfig(patch, 'default');
    setConfig(next);
    if (patch.layout && patch.layout !== 'auto') {
      setPreviewSize(patch.layout);
    }
    if (patch.textSize) {
      onWidgetTextSizeChange?.(patch.textSize);
      syncNativeWidgetTextSize(patch.textSize);
    }
    syncNativeWidgetConfig(next as unknown as Record<string, unknown>);
  };

  const currentSizeIndex = Math.max(
    0,
    WIDGET_TEXT_SIZE_OPTIONS.findIndex((opt) => opt.id === config.textSize)
  );
  const currentSizeOption = getWidgetTextSizeOption(config.textSize);

  const stepTextSize = (delta: -1 | 1) => {
    const nextIdx = Math.min(
      WIDGET_TEXT_SIZE_OPTIONS.length - 1,
      Math.max(0, currentSizeIndex + delta)
    );
    updateConfig({ textSize: WIDGET_TEXT_SIZE_OPTIONS[nextIdx].id });
  };

  // Ordered quick actions list for editor: enabled first in saved order, then disabled
  const orderedActionsForEditor = useMemo(() => {
    const enabled = config.quickActions;
    const disabled = ALL_WIDGET_QUICK_ACTION_IDS.filter((id) => !enabled.includes(id));
    return [...enabled, ...disabled];
  }, [config.quickActions]);

  const effectivePreviewTheme: 'light' | 'dark' | 'amoled' = useMemo(() => {
    if (config.theme !== 'auto') return config.theme;
    if (resolvedAppTheme === 'dark') return amoledMode ? 'amoled' : 'dark';
    return 'light';
  }, [config.theme, resolvedAppTheme, amoledMode]);

  const selectedPalette=activePersonalPalette(usePersonalPalettes());
  const previewPalette=widgetPalettePreview(selectedPalette,effectivePreviewTheme,config.opacity);
  const previewIsDark = effectivePreviewTheme !== 'light';

  const previewArticles = useMemo(() => {
    const combinedRead = new Set<string>(readKeySet ? Array.from(readKeySet) : []);
    for (const k of previewReadKeys) {if(combinedRead.has(k))combinedRead.delete(k);else combinedRead.add(k);}
    const filtered = filterArticlesForWidget(articles, config, combinedRead);
    const maxPreviewRows = previewSize === '2x2' ? 2 : previewSize === '4x2' ? 2 : 4;
    if (filtered.length > 0) {
      return filtered.slice(0, maxPreviewRows);
    }
    if (config.unreadOnly && articles.length > 0) {
      return [];
    }
    return [
      {
        id: 'sample-1',
        articleKey: 'sample-1',
        feedId: 'sample',
        title: 'Nuove frontiere per il design editoriale su mobile e desktop',
        link: 'https://example.com/1',
        sourceName: APP_NAME,
        sourceUrl: 'https://example.com',
        faviconUrl: '',
        category: 'Tech',
        author: '',
        publishedAt: new Date(Date.now() - 14 * 60_000).toISOString(),
        excerpt: '',
        paragraphs: [],
        imageUrl: '',
        readMinutes: 2,
      },
      {
        id: 'sample-2',
        articleKey: 'sample-2',
        feedId: 'sample',
        title: 'Come organizzare i feed RSS con filtri rapidi e lettura vocale',
        link: 'https://example.com/2',
        sourceName: 'Redazione',
        sourceUrl: 'https://example.com',
        faviconUrl: '',
        category: 'Guide',
        author: '',
        publishedAt: new Date(Date.now() - 48 * 60_000).toISOString(),
        excerpt: '',
        paragraphs: [],
        imageUrl: '',
        readMinutes: 3,
      },
      {
        id: 'sample-3',
        articleKey: 'sample-3',
        feedId: 'sample',
        title: 'Offerte tech del giorno: monitoraggio automatico dei cali di prezzo',
        link: 'https://example.com/3',
        sourceName: 'Offerte',
        sourceUrl: 'https://example.com',
        faviconUrl: '',
        category: 'Tech',
        author: '',
        publishedAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
        excerpt: '',
        paragraphs: [],
        imageUrl: '',
        readMinutes: 2,
      },
    ].slice(0, maxPreviewRows);
  }, [articles, config, previewSize, readKeySet, previewReadKeys]);

  const visibleQuickActions = useMemo(
    () =>
      config.showQuickActions
        ? getVisibleQuickActions(config.quickActions, previewSize)
        : [],
    [config.showQuickActions, config.quickActions, previewSize]
  );

  const syncClockLabel = useMemo(() => {
    const dt = lastUpdated ?? new Date();
    return dt.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  }, [lastUpdated]);

  const handlePinWidget = () => {
    syncNativeWidget(articles, rssFeeds, true);
    syncNativeWidgetConfig(config as unknown as Record<string, unknown>);
    syncNativeWidgetTextSize(config.textSize);
    const ok = requestPinNativeWidget();
    setPinNotice(
      ok
        ? 'Richiesta inviata: conferma sul popup del dispositivo per aggiungere il widget alla schermata Home.'
        : 'Tieni premuto su uno spazio vuoto della schermata Home, scegli «Widget» e seleziona FeedMiao.'
    );
  };

  const toggleSourceSelection = (name: string) => {
    const exists = config.selectedSources.includes(name);
    const next = exists
      ? config.selectedSources.filter((s) => s !== name)
      : [...config.selectedSources, name];
    updateConfig({ selectedSources: next });
  };

  const handleToggleQuickAction = (id: WidgetQuickActionId) => {
    updateConfig({ quickActions: toggleWidgetQuickAction(config.quickActions, id) });
  };

  const handleMoveQuickAction = (id: WidgetQuickActionId, delta: -1 | 1) => {
    updateConfig({ quickActions: moveWidgetQuickAction(config.quickActions, id, delta) });
  };

  const togglePreviewSave = (key: string) => {
    setPreviewSavedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const togglePreviewRead = (key: string) => {
    setPreviewReadKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <section className="max-w-2xl mx-auto space-y-5 pb-8">
      {header}

      {/* ANTEPRIMA INTERATTIVA */}
      <div className="space-y-2">
        <div className="px-1 flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Anteprima widget
          </h2>
          <div
            role="tablist"
            aria-label="Dimensione anteprima widget"
            className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08]"
          >
            {(['2x2', '4x2', '4x4'] as WidgetLayoutSize[]).map((sz) => {
              const active = previewSize === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPreviewSize(sz)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                      : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                  }`}
                >
                  {sz.replace('x', '×')}
                </button>
              );
            })}
          </div>
        </div>

        {/* Wallpaper backdrop to showcase transparency clearly */}
        <div
          className="rounded-2xl p-4 sm:p-5 border border-pal-lilac/60 dark:border-white/[0.08] flex justify-center overflow-hidden"
          style={{
            background: previewIsDark
              ? 'radial-gradient(circle at 20% 20%, #2F1D4A 0%, #161021 55%, #0D0B14 100%)'
              : 'radial-gradient(circle at 20% 20%, #E7DDF8 0%, #ECE9F4 55%, #DFDCE8 100%)',
          }}
        >
          <div
            className={`w-full transition-all duration-200 rounded-[14px] overflow-hidden border backdrop-blur-md ${
              previewSize === '2x2' ? 'max-w-[235px]' : 'max-w-[400px]'
            } ${
              effectivePreviewTheme === 'amoled'
                ? 'border-[#1F1F26] text-[#F6F5F9]'
                : effectivePreviewTheme === 'dark'
                  ? 'border-[#2E2538] text-[#F6F5F9]'
                  : 'border-[#E5DCF4] text-[#15101F]'
            }`}
            style={{ backgroundColor: previewPalette.surface, color: previewPalette.title, borderColor: previewPalette.divider, "--widget-preview-muted":previewPalette.muted, "--widget-preview-accent":previewPalette.accent, "--widget-preview-divider":previewPalette.divider } as React.CSSProperties}
          >
            {/* 6-color Minimal Editorial top bar */}
            <div className="px-3 pt-[1px]" aria-hidden="true">
              <div className="h-[3px] w-full flex overflow-hidden rounded-b-sm">
                {previewPalette.ribbon.map((color,index) => (
                  <span
                    key={index}
                    className="flex-1 h-full"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            {/* Widget Header */}
            <div
              className={`flex items-center justify-between gap-2 px-3 py-2 border-b ${
                effectivePreviewTheme === 'amoled'
                  ? 'border-[var(--widget-preview-divider)]'
                  : effectivePreviewTheme === 'dark'
                    ? 'border-[var(--widget-preview-divider)]'
                    : 'border-[var(--widget-preview-divider)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <AppIcon
                  width={20}
                  height={20}
                  className="h-5 w-5 shrink-0 select-none"
                />
                <div className="min-w-0">
                  <p className="font-editorial text-[13px] font-bold leading-tight truncate">
                    {APP_NAME}
                  </p>
                  <p
                    className={`text-[10.5px] leading-tight truncate tabular-nums ${
                      'text-[var(--widget-preview-muted)]'
                    }`}
                  >
                    {previewSize === '2x2'
                      ? `Agg. ${syncClockLabel}`
                      : `Agg. ${syncClockLabel} · ${previewArticles.length} ${
                          previewArticles.length === 1 ? 'notizia' : 'notizie'
                        }${config.unreadOnly ? ' non lette' : ''}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {previewSize !== '2x2' && (
                  <span
                    className={`p-1.5 rounded-lg ${
                      'text-[var(--widget-preview-muted)]'
                    }`}
                    aria-hidden="true"
                  >
                    <Settings2 className="w-3.5 h-3.5" strokeWidth={1.85} />
                  </span>
                )}
                <span
                  className={`p-1.5 rounded-lg ${
                    'text-[var(--widget-preview-accent)]'
                  }`}
                  aria-hidden="true"
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.9} />
                </span>
              </div>
            </div>

            {/* Article rows */}
            <div
              className={`px-3 divide-y ${
                effectivePreviewTheme === 'amoled'
                  ? 'divide-[var(--widget-preview-divider)]'
                  : effectivePreviewTheme === 'dark'
                    ? 'divide-[var(--widget-preview-divider)]'
                    : 'divide-[var(--widget-preview-divider)]'
              }`}
            >
              {previewArticles.length === 0 ? (
                <p
                  className={`py-6 text-center text-xs ${
                    'text-[var(--widget-preview-muted)]'
                  }`}
                >
                  Tutte le notizie selezionate sono già state lette.
                </p>
              ) : (
                previewArticles.map((item) => {
                  const isSaved =
                    Boolean(savedKeySet?.has(item.articleKey)) !== previewSavedKeys.has(item.articleKey);
                  const isRead = Boolean(readKeySet?.has(item.articleKey)) !== previewReadKeys.has(item.articleKey);
                  const rel = formatRelativeTimeIt(item.publishedAt);
                  const isCompact = previewSize === '2x2';

                  return (
                    <div
                      key={item.articleKey}
                      className="py-2 flex items-start gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="min-w-0 flex items-center gap-1 text-[10.5px] truncate">
                            <span
                              className={`font-semibold truncate ${
                                'text-[var(--widget-preview-accent)]'
                              }`}
                            >
                              {item.sourceName}
                            </span>
                            {rel && (
                              <span
                                className={`shrink-0 ${
                                  'text-[var(--widget-preview-muted)]'
                                }`}
                              >
                                · {rel}
                              </span>
                            )}
                          </div>

                          {!isCompact && (
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => togglePreviewSave(item.articleKey)}
                                aria-label={isSaved?"Rimuovi dai salvati nell’anteprima":"Salva articolo nell’anteprima"}
                                aria-pressed={isSaved}
                                className={`p-1 rounded transition-colors ${
                                  isSaved ? 'text-[var(--widget-preview-accent)]' : 'text-[var(--widget-preview-muted)]'
                                }`}
                              >
                                <Bookmark
                                  className="w-3.5 h-3.5"
                                  strokeWidth={1.85}
                                  fill={isSaved ? 'currentColor' : 'none'}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => togglePreviewRead(item.articleKey)}
                                aria-label={isRead?"Segna non letto nell’anteprima":"Segna letto nell’anteprima"}
                                aria-pressed={isRead}
                                className={`p-1 rounded transition-colors ${
                                  isRead ? 'text-[var(--widget-preview-accent)]' : 'text-[var(--widget-preview-muted)]'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" strokeWidth={2} />
                              </button>
                            </div>
                          )}
                        </div>

                        <p
                          style={{color:isRead?previewPalette.read:previewPalette.title}}
                          className={`mt-0.5 font-editorial font-semibold leading-snug ${
                            previewSize === '4x4' ? 'line-clamp-3' : 'line-clamp-2'
                          } ${
                            isCompact ? 'text-[12px]' : currentSizeOption.previewClass
                          }`}
                        >
                          {item.title}
                        </p>
                      </div>

                      {!isCompact && config.showThumbnails && item.imageUrl && (
                        <img
                          src={item.imageUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-[8px] object-cover shrink-0 mt-0.5"
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Adaptive Quick Actions Bar */}
            {visibleQuickActions.length > 0 && (
              <div
                className={`px-2 py-1.5 border-t flex items-center justify-around gap-1 ${
                  effectivePreviewTheme === 'amoled'
                    ? 'border-[var(--widget-preview-divider)]'
                    : effectivePreviewTheme === 'dark'
                      ? 'border-[var(--widget-preview-divider)]'
                      : 'border-[var(--widget-preview-divider)]'
                }`}
              >
                {visibleQuickActions.map((actionId) => {
                  const meta = WIDGET_QUICK_ACTIONS.find((a) => a.id === actionId);
                  return (
                    <div
                      key={actionId}
                      className="flex-1 min-w-0 flex flex-col items-center justify-center py-1 gap-0.5"
                    >
                      <span
                        className={'text-[var(--widget-preview-accent)]'}
                      >
                        {renderWidgetQuickActionIcon(actionId, 'w-3.5 h-3.5')}
                      </span>
                      {previewSize === '4x4' && meta && (
                        <span
                          className={`text-[9.5px] truncate max-w-full ${
                            'text-[var(--widget-preview-muted)]'
                          }`}
                        >
                          {meta.shortLabel}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ASPETTO E LAYOUT */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Aspetto e layout
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          {/* Layout */}
          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                Layout adattivo
              </span>
              <span className="text-[12.5px] text-pal-muted dark:text-pal-lilac/80">
                {WIDGET_LAYOUT_OPTIONS.find((o) => o.id === config.layout)?.hint}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="Layout del widget"
              className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08]"
            >
              {WIDGET_LAYOUT_OPTIONS.map((opt) => {
                const active = config.layout === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => updateConfig({ layout: opt.id })}
                    className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
          </div>

          {/* Theme */}
          <div className="p-4 space-y-2.5">
            <span className="block text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
              Tema del widget
            </span>
            <div
              role="radiogroup"
              aria-label="Tema del widget"
              className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08]"
            >
              {WIDGET_THEME_OPTIONS.map((opt) => {
                const active = config.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => updateConfig({ theme: opt.id })}
                    className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
          </div>

          {/* Opacity / Transparency */}
          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="widget-opacity-slider"
                className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist"
              >
                Trasparenza sfondo
              </label>
              <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                {100 - config.opacity}% trasparente
              </span>
            </div>
            <input
              id="widget-opacity-slider"
              type="range"
              min={40}
              max={100}
              step={5}
              value={config.opacity}
              onChange={(e) => updateConfig({ opacity: Number(e.target.value) })}
              className="w-full accent-pal-royal dark:accent-pal-amethyst cursor-pointer"
            />
          </div>

          {/* Text size */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                Dimensione del testo
              </span>
              <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                {currentSizeOption.titleSp} pt
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepTextSize(-1)}
                disabled={currentSizeIndex === 0}
                aria-label="Rimpicciolisci testo del widget"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08] text-xs font-semibold text-pal-deep dark:text-pal-mist disabled:opacity-40 shrink-0"
              >
                A−
              </button>

              <div
                role="radiogroup"
                aria-label="Dimensione del testo nel widget"
                className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08] flex-1 min-w-0"
              >
                {WIDGET_TEXT_SIZE_OPTIONS.map((opt) => {
                  const active = config.textSize === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => updateConfig({ textSize: opt.id })}
                      className={`min-h-[36px] px-1 rounded-lg text-xs font-semibold transition-colors truncate ${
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

              <button
                type="button"
                onClick={() => stepTextSize(1)}
                disabled={currentSizeIndex === WIDGET_TEXT_SIZE_OPTIONS.length - 1}
                aria-label="Ingrandisci testo del widget"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08] text-sm font-semibold text-pal-deep dark:text-pal-mist disabled:opacity-40 shrink-0"
              >
                A+
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* CONTENUTI E FILTRI */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Contenuti e filtri
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          {/* Max articles */}
          <div className="p-4 space-y-2.5">
            <span className="block text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
              Numero di articoli
            </span>
            <div
              role="radiogroup"
              aria-label="Numero massimo di articoli nel widget"
              className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-pal-mist/80 dark:bg-pal-dark-bg/70 border border-pal-lilac/60 dark:border-white/[0.08]"
            >
              {WIDGET_MAX_ARTICLES_OPTIONS.map((opt) => {
                const active = config.maxArticles === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => updateConfig({ maxArticles: opt.value })}
                    className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg'
                        : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                    }`}
                  >
                    {opt.value === 50 ? 'Tutti' : opt.value}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Unread only */}
          <button
            type="button"
            role="switch"
            aria-checked={config.unreadOnly}
            onClick={() => updateConfig({ unreadOnly: !config.unreadOnly })}
            className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] transition-colors"
          >
            <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
              Solo notizie non lette
            </span>
            <span
              className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                config.unreadOnly
                  ? 'bg-pal-royal dark:bg-pal-amethyst'
                  : 'bg-pal-lilac dark:bg-white/[0.18]'
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                  config.unreadOnly ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          {/* Side thumbnails */}
          <button
            type="button"
            role="switch"
            aria-checked={config.showThumbnails}
            onClick={() => updateConfig({ showThumbnails: !config.showThumbnails })}
            className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] transition-colors"
          >
            <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
              Miniature laterali
            </span>
            <span
              className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                config.showThumbnails
                  ? 'bg-pal-royal dark:bg-pal-amethyst'
                  : 'bg-pal-lilac dark:bg-white/[0.18]'
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                  config.showThumbnails ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          {/* Source selector */}
          <div>
            <button
              type="button"
              onClick={() => setSourcesExpanded((prev) => !prev)}
              aria-expanded={sourcesExpanded}
              className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] transition-colors"
            >
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
                Fonti nel widget
              </span>
              <span className="inline-flex items-center gap-1.5 text-[13px] text-pal-muted dark:text-pal-lilac/80">
                <span>
                  {config.selectedSources.length === 0
                    ? 'Tutte'
                    : `${config.selectedSources.length} selezionate`}
                </span>
                {sourcesExpanded ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>

            {sourcesExpanded && (
              <div className="px-4 pb-3.5 pt-1 border-t border-pal-lilac/35 dark:border-white/[0.06] space-y-2">
                {config.selectedSources.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateConfig({ selectedSources: [] })}
                    className="text-xs font-semibold text-pal-royal dark:text-pal-amethyst hover:underline"
                  >
                    Mostra tutte le fonti
                  </button>
                )}
                {enabledFeedNames.length === 0 ? (
                  <p className="text-xs text-pal-muted dark:text-pal-lilac/75">
                    Aggiungi almeno una fonte RSS per filtrarla nel widget.
                  </p>
                ) : (
                  <div className="divide-y divide-pal-lilac/30 dark:divide-white/[0.06] max-h-56 overflow-y-auto">
                    {enabledFeedNames.map((name) => {
                      const selected = config.selectedSources.includes(name);
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => toggleSourceSelection(name)}
                          className="w-full py-2.5 min-h-[44px] flex items-center justify-between gap-3 text-left"
                        >
                          <span className="text-[13.5px] text-pal-deep dark:text-pal-mist truncate">
                            {name}
                          </span>
                          <span
                            className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              selected
                                ? 'bg-pal-royal border-pal-royal text-white dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                                : 'border-pal-lilac dark:border-white/[0.22]'
                            }`}
                          >
                            {selected && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BARRA AZIONI RAPIDE */}
      <div className="space-y-1.5">
        <div className="px-1 flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
            Barra azioni rapide
          </h2>
          <span className="text-[11px] tabular-nums text-pal-muted dark:text-pal-lilac/75">
            {config.quickActions.length} attive
          </span>
        </div>

        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          <button
            type="button"
            role="switch"
            aria-checked={config.showQuickActions}
            onClick={() => updateConfig({ showQuickActions: !config.showQuickActions })}
            className="w-full px-4 py-3 min-h-[52px] flex items-center justify-between gap-3 text-left hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] transition-colors"
          >
            <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist">
              Mostra azioni rapide
            </span>
            <span
              className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                config.showQuickActions
                  ? 'bg-pal-royal dark:bg-pal-amethyst'
                  : 'bg-pal-lilac dark:bg-white/[0.18]'
              }`}
            >
              <span
                className={`h-5 w-5 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${
                  config.showQuickActions ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          {config.showQuickActions &&
            orderedActionsForEditor.map((actionId) => {
              const meta = WIDGET_QUICK_ACTIONS.find((a) => a.id === actionId);
              if (!meta) return null;
              const enabledIdx = config.quickActions.indexOf(actionId);
              const isEnabled = enabledIdx >= 0;
              return (
                <div
                  key={actionId}
                  className="px-3.5 py-2 min-h-[50px] flex items-center gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleQuickAction(actionId)}
                    className="flex-1 min-w-0 min-h-[44px] flex items-center gap-3 text-left"
                    aria-pressed={isEnabled}
                  >
                    <span
                      className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        isEnabled
                          ? 'bg-pal-royal border-pal-royal text-white dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                          : 'border-pal-lilac dark:border-white/[0.22]'
                      }`}
                    >
                      {isEnabled && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                    </span>
                    <span className="text-pal-royal dark:text-pal-amethyst shrink-0">
                      {renderWidgetQuickActionIcon(actionId, 'w-[18px] h-[18px]')}
                    </span>
                    <span
                      className={`text-[14px] truncate ${
                        isEnabled
                          ? 'font-medium text-pal-deep dark:text-pal-mist'
                          : 'text-pal-muted dark:text-pal-lilac/65'
                      }`}
                    >
                      {meta.label}
                    </span>
                  </button>

                  {isEnabled && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveQuickAction(actionId, -1)}
                        disabled={enabledIdx === 0}
                        aria-label={`Sposta su ${meta.label}`}
                        className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                      >
                        <ArrowUp className="w-4 h-4" strokeWidth={1.9} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveQuickAction(actionId, 1)}
                        disabled={enabledIdx === config.quickActions.length - 1}
                        aria-label={`Sposta giù ${meta.label}`}
                        className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl text-pal-muted dark:text-pal-lilac hover:bg-pal-mist dark:hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                      >
                        <ArrowDown className="w-4 h-4" strokeWidth={1.9} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
        </div>

        <p className="px-1 text-[12px] leading-relaxed text-pal-muted dark:text-pal-lilac/75">
          Le azioni visibili si adattano automaticamente alle dimensioni del widget (2×2 fino a 3 · 4×2 fino a 5 · 4×4 fino a 6). Su Android ogni widget installato può avere preferenze indipendenti toccando l’icona impostazioni del widget.
        </p>
      </div>

      {/* SCHERMATA HOME */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Schermata Home
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          {canPin && (
            <button
              type="button"
              onClick={handlePinWidget}
              className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center gap-3.5 text-left transition-colors"
            >
              <Plus
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-royal dark:text-pal-amethyst">
                Aggiungi alla schermata Home
              </span>
            </button>
          )}

          {pinNotice && (
            <p
              role="status"
              className="px-4 py-3 text-[12.5px] leading-relaxed text-pal-deep dark:text-pal-mist bg-pal-mist/40 dark:bg-white/[0.03]"
            >
              {pinNotice}
            </p>
          )}

          <div className="px-4 py-3.5 space-y-1.5">
            <p className="text-[14px] font-medium text-pal-deep dark:text-pal-mist">
              Come posizionarlo su Android o tablet
            </p>
            <ol className="space-y-1 text-[12.5px] leading-relaxed text-pal-muted dark:text-pal-lilac/80 list-decimal list-inside">
              <li>Tieni premuto su uno spazio vuoto della schermata Home.</li>
              <li>Tocca «Widget» e seleziona «{APP_NAME}».</li>
              <li>Ridimensionalo in 2×2, 4×2 o 4×4 e personalizza fonti e azioni rapide.</li>
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
