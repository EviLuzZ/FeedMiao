import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Compass,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Rss,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { AddSiteModal } from './components/AddSiteModal';
import { SourceFavicon } from './components/ArticleImage';
import { ConfirmDriveModal } from './components/ConfirmDriveModal';
import { DiscoverCard } from './components/DiscoverCard';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { ReaderDrawer } from './components/ReaderDrawer';
import { SettingsView } from './components/SettingsView';
import { SitesView } from './components/SitesView';
import { useFeedLibrary } from './hooks/useFeedLibrary';
import { useReadingStats } from './hooks/useReadingStats';
import { APP_ICON_URL, APP_NAME } from './lib/appInfo';
import { fetchBatchFeeds, syncNativeWidget } from './lib/clientRss';
import { logAppError } from './lib/errorLogger';
import { getRecommendedSites } from './lib/recommendations';
import {
  formatRelativeTimeIt,
  getSwatchByIndex,
  getSwatchForCategory,
  type ActiveView,
  type Article,
  type FeedFetchStatus,
} from './types/feed';

export default function App() {
  const library = useFeedLibrary();
  const readingStats = useReadingStats();
  const [activeView, setActiveView] = useState<ActiveView>('feed');

  const [articles, setArticles] = useState<Article[]>([]);
  const [feedStatuses, setFeedStatuses] = useState<Record<string, FeedFetchStatus>>({});
  const [loadingFeeds, setLoadingFeeds] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>('Tutti');
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [readerArticle, setReaderArticle] = useState<Article | null>(null);
  const [showAllSuggested, setShowAllSuggested] = useState(false);

  const recommendedProposals = useMemo(
    () => getRecommendedSites(readingStats.sessions, library.feeds, 10),
    [readingStats.sessions, library.feeds]
  );

  const visibleProposals = showAllSuggested
    ? recommendedProposals
    : recommendedProposals.slice(0, 2);

  const enabledFeeds = useMemo(
    () => library.feeds.filter((f) => f.enabled),
    [library.feeds]
  );

  const enabledFeedsSignature = useMemo(
    () =>
      enabledFeeds
        .map((f) => `${f.id}|${f.url}|${f.name}|${f.category}`)
        .sort()
        .join(';;'),
    [enabledFeeds]
  );

  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef(0);

  const fetchAllFeeds = useCallback(
    async (forceRefresh = false) => {
      fetchAbortRef.current?.abort();
      const requestSeq = ++fetchSeqRef.current;

      if (enabledFeeds.length === 0) {
        fetchAbortRef.current = null;
        setArticles([]);
        setFeedStatuses({});
        setLoadingFeeds(false);
        setFetchError(null);
        return;
      }

      const controller = new AbortController();
      fetchAbortRef.current = controller;

      setLoadingFeeds(true);
      setFetchError(null);
      try {
        const data = await fetchBatchFeeds(
          enabledFeeds.map((f) => ({
            id: f.id,
            url: f.url,
            name: f.name,
            siteUrl: f.siteUrl,
            category: f.category,
            faviconUrl: f.faviconUrl,
          })),
          forceRefresh,
          controller.signal
        );
        if (requestSeq !== fetchSeqRef.current) return;

        setArticles(Array.isArray(data.articles) ? data.articles : []);
        const statusMap: Record<string, FeedFetchStatus> = {};
        if (Array.isArray(data.feedStatuses)) {
          for (const st of data.feedStatuses as FeedFetchStatus[]) {
            statusMap[st.feedId] = st;
            if (!st.ok && st.error) {
              const failedFeed = enabledFeeds.find((f) => f.id === st.feedId);
              logAppError({
                source: 'rss',
                message: st.error,
                details: failedFeed ? failedFeed.name : st.feedId,
              });
            }
          }
        }
        setFeedStatuses(statusMap);
        setLastUpdated(data.fetchedAt || new Date().toISOString());
      } catch (err) {
        if (controller.signal.aborted || requestSeq !== fetchSeqRef.current) {
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Errore di rete durante il caricamento dei feed RSS.';
        setFetchError(msg);
        logAppError({
          source: 'network',
          message: msg,
        });
      } finally {
        if (requestSeq === fetchSeqRef.current) {
          setLoadingFeeds(false);
        }
      }
    },
    [enabledFeeds]
  );

  useEffect(() => {
    if (library.driveLoading) return;
    fetchAllFeeds(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library.driveLoading, enabledFeedsSignature]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, []);

  // Keep Android home screen widget updated with the latest articles and active feeds
  useEffect(() => {
    syncNativeWidget(articles, library.feeds);
  }, [articles, library.feeds]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const f of enabledFeeds) {
      if (f.category) set.add(f.category);
    }
    return Array.from(set);
  }, [enabledFeeds]);

  // Clear stale filters if the user removes or pauses the currently filtered source/category
  useEffect(() => {
    if (
      selectedSourceId &&
      !enabledFeeds.some((f) => f.id === selectedSourceId)
    ) {
      setSelectedSourceId(null);
    }
  }, [enabledFeeds, selectedSourceId]);

  useEffect(() => {
    if (
      selectedCategory !== 'Tutti' &&
      !availableCategories.includes(selectedCategory)
    ) {
      setSelectedCategory('Tutti');
    }
  }, [availableCategories, selectedCategory]);

  const handleFilterSource = useCallback((id: string) => {
    setSelectedSourceId(id);
    setSelectedCategory('Tutti');
  }, []);

  const handleOpenFeedView = useCallback(() => setActiveView('feed'), []);

  const handleReadingComplete = useCallback(
    (art: Article, sec: number) => readingStats.recordSession(art, sec, 'drawer'),
    [readingStats.recordSession]
  );

  const filteredArticles = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    return articles.filter((art) => {
      if (selectedCategory !== 'Tutti' && art.category !== selectedCategory) {
        return false;
      }
      if (selectedSourceId && art.feedId !== selectedSourceId) {
        return false;
      }
      if (queryLower) {
        const hay = `${art.title} ${art.excerpt} ${art.sourceName} ${art.category}`.toLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    });
  }, [articles, selectedCategory, selectedSourceId, searchQuery]);

  const todayFormatted = useMemo(() => {
    const raw = new Intl.DateTimeFormat('it-IT', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date());
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, []);

  const selectedSourceObj = selectedSourceId
    ? library.feeds.find((f) => f.id === selectedSourceId) || null
    : null;

  // Compact Google Sync button at the bottom of Settings
  const googleSyncControl = library.needsAuth ? (
    <div className="flex flex-col items-center gap-2.5">
      {library.authNotice && (
        <div
          role="alert"
          className="w-full rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 px-3 py-2 text-xs text-center text-pal-deep dark:text-pal-mist"
        >
          {library.authNotice}
        </div>
      )}
      <GoogleSignInButton
        onClick={library.signIn}
        disabled={library.isLoggingIn || library.isCheckingAuth}
        label="Sincronizza con Google"
      />
    </div>
  ) : (
    <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 px-4 py-3.5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Cloud className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-pal-deep dark:text-pal-mist truncate">
              {library.user?.email || library.user?.displayName || 'Account Google'}
            </p>
            <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate">
              {library.lastSyncedAt
                ? `Sincronizzato ${formatRelativeTimeIt(library.lastSyncedAt)}`
                : 'Google Drive collegato'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={library.reloadFromDrive}
            disabled={library.driveLoading}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/50 transition-colors"
          >
            Ricarica
          </button>
          <button
            type="button"
            onClick={library.signOut}
            title="Disconnetti account Google"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-medium text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/60 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Esci</span>
          </button>
        </div>
      </div>

      {library.hasUnsyncedLocalChanges && (
        <button
          type="button"
          onClick={library.requestSyncLocalToDrive}
          className="w-full py-2 px-3 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold transition-colors"
        >
          Salva modifiche su Google Drive
        </button>
      )}
    </div>
  );

  // Proposed sites block: 2 cards at the bottom with "Mostra altri" toggle (personalized by reading habits)
  const proposedSitesBlock = recommendedProposals.length > 0 && (
    <div className="space-y-3 pt-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
          Siti proposti
        </h2>
        {recommendedProposals.length > 2 && (
          <button
            type="button"
            onClick={() => setShowAllSuggested((prev) => !prev)}
            className="text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:underline whitespace-nowrap"
          >
            {showAllSuggested
              ? 'Mostra meno'
              : `Mostra altri (${recommendedProposals.length - 2})`}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {visibleProposals.map((rec, idx) => (
          <button
            key={rec.site.id}
            type="button"
            onClick={() =>
              library.requestAddFeed({
                name: rec.site.name,
                url: rec.site.url,
                siteUrl: rec.site.siteUrl,
                category: rec.site.category,
                faviconUrl: rec.site.faviconUrl,
              })
            }
            className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-left transition-colors ${getSwatchByIndex(idx).cardClass}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <SourceFavicon
                src={rec.site.faviconUrl}
                name={rec.site.name}
                size="md"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                  {rec.site.name}
                </p>
                <p className="text-xs text-pal-muted dark:text-pal-lilac truncate">
                  {rec.basedOnReading ? rec.reason : rec.site.category}
                </p>
              </div>
            </div>
            <Plus className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-pal-mist dark:bg-pal-dark-bg text-pal-deep dark:text-pal-mist safe-main-pb safe-px">
      {/* Signature 5-Color Ribbon with top safe-area inset */}
      <div
        className="sticky top-0 z-40 bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md safe-pt"
        aria-hidden="true"
      >
        <div className="h-1.5 w-full pastel-ribbon" />
      </div>

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
        {library.driveError && (
          <div
            role="alert"
            className="mb-6 rounded-2xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 p-4 flex items-center justify-between gap-4"
          >
            <p className="text-sm text-pal-deep dark:text-pal-mist">
              {library.driveError}
            </p>
            <button
              type="button"
              onClick={library.reloadFromDrive}
              className="px-3.5 py-1.5 rounded-lg bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Riprova
            </button>
          </div>
        )}

        {activeView === 'feed' && (
          <div className="max-w-3xl mx-auto">
            {/* Main Discover RSS Feed Stream */}
            <div className="min-w-0 space-y-5">
              {/* Utility Bar */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={APP_ICON_URL}
                    alt={APP_NAME}
                    width={46}
                    height={46}
                    className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl shadow-xs shrink-0 select-none"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac truncate">
                      {todayFormatted}
                      <span aria-hidden="true" className="mx-2">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        {enabledFeeds.length}{' '}
                        {enabledFeeds.length === 1 ? 'sito attivo' : 'siti attivi'}
                      </span>
                      {lastUpdated && (
                        <>
                          <span aria-hidden="true" className="mx-2">
                            ·
                          </span>
                          <span>Aggiornato {formatRelativeTimeIt(lastUpdated)}</span>
                        </>
                      )}
                    </p>
                    <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist truncate">
                      {selectedSourceObj ? selectedSourceObj.name : APP_NAME}
                    </h1>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-52">
                    <Search
                      className="w-4 h-4 text-pal-amethyst absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cerca nei titoli…"
                      aria-label="Cerca tra gli articoli"
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => fetchAllFeeds(true)}
                    disabled={loadingFeeds || enabledFeeds.length === 0}
                    aria-label="Aggiorna feed RSS"
                    title="Aggiorna feed"
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${loadingFeeds ? 'animate-spin' : ''}`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      library.setTheme(
                        library.resolvedTheme === 'dark' ? 'light' : 'dark'
                      )
                    }
                    aria-label={
                      library.resolvedTheme === 'dark'
                        ? 'Passa al tema chiaro'
                        : 'Passa al tema scuro'
                    }
                    title={
                      library.resolvedTheme === 'dark'
                        ? 'Tema chiaro'
                        : 'Tema scuro'
                    }
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 transition-colors"
                  >
                    {library.resolvedTheme === 'dark' ? (
                      <Sun className="w-4 h-4" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* User's Saved Sites at the Top */}
              <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
                    I tuoi siti
                  </h2>
                  {library.feeds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveView('sites')}
                      className="text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:underline"
                    >
                      Gestisci
                    </button>
                  )}
                </div>

                {library.feeds.length === 0 ? (
                  <p className="mt-2 text-xs text-pal-muted dark:text-pal-lilac">
                    Qui appariranno i siti che aggiungi con il tasto «+» in basso o dalla sezione Siti.
                  </p>
                ) : (
                  <div className="mt-3 flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    {library.feeds.map((feed) => {
                      const isSelected = selectedSourceId === feed.id;
                      const count = feedStatuses[feed.id]?.count;
                      return (
                        <div
                          key={feed.id}
                          className={`inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl border shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                              : 'bg-pal-mist dark:bg-pal-dark-bg/65 border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSourceId(isSelected ? null : feed.id);
                              setSelectedCategory('Tutti');
                            }}
                            className={`inline-flex items-center gap-2 text-xs font-semibold whitespace-nowrap ${
                              !feed.enabled && !isSelected ? 'opacity-55 line-through' : ''
                            }`}
                          >
                            <SourceFavicon
                              src={feed.faviconUrl}
                              name={feed.name}
                            />
                            <span className="max-w-[140px] truncate">{feed.name}</span>
                            {feed.enabled && typeof count === 'number' && (
                              <span
                                className={`font-mono tabular-nums text-[11px] ${
                                  isSelected
                                    ? 'text-pal-mist/85 dark:text-pal-dark-bg/80'
                                    : 'text-pal-muted dark:text-pal-lilac'
                                }`}
                              >
                                {count}
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => library.requestRemoveFeed(feed)}
                            aria-label={`Rimuovi ${feed.name}`}
                            title="Rimuovi sito"
                            className={`inline-flex items-center justify-center h-6 w-6 rounded-lg transition-colors ${
                              isSelected
                                ? 'text-pal-mist/80 hover:bg-white/15 dark:text-pal-dark-bg/80 dark:hover:bg-black/10'
                                : 'text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/45 dark:hover:bg-pal-royal/60'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Category Filter Row */}
              {availableCategories.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                  {['Tutti', ...availableCategories].map((cat) => {
                    const active = selectedCategory === cat && !selectedSourceId;
                    const swatch = getSwatchForCategory(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat);
                          setSelectedSourceId(null);
                        }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? swatch.activeTabClass
                            : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}

                  {selectedSourceObj && (
                    <button
                      type="button"
                      onClick={() => setSelectedSourceId(null)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <span>{selectedSourceObj.name}</span>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {/* Fetch Error */}
              {fetchError && (
                <div
                  role="alert"
                  className="rounded-2xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 p-4 flex items-center justify-between gap-4"
                >
                  <p className="text-sm text-pal-deep dark:text-pal-mist">
                    {fetchError}
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchAllFeeds(true)}
                    className="px-3.5 py-1.5 rounded-lg bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Riprova
                  </button>
                </div>
              )}

              {/* Loading Skeletons or Article Stream */}
              {library.driveLoading || (loadingFeeds && articles.length === 0) ? (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/70 dark:border-pal-amethyst/25 overflow-hidden animate-pulse">
                    <div className="aspect-[16/9] bg-pal-lilac/35 dark:bg-pal-deep" />
                    <div className="p-6 space-y-3">
                      <div className="h-3 w-36 rounded bg-pal-lilac/55 dark:bg-pal-amethyst/25" />
                      <div className="h-6 w-4/5 rounded bg-pal-lilac/55 dark:bg-pal-amethyst/25" />
                      <div className="h-4 w-full rounded bg-pal-lilac/35 dark:bg-pal-amethyst/15" />
                    </div>
                  </div>
                  {[0, 1, 2].map((n) => (
                    <div
                      key={n}
                      className={`rounded-2xl border p-5 flex items-center justify-between gap-4 animate-pulse ${getSwatchByIndex(n).cardClass}`}
                    >
                      <div className="flex-1 space-y-2.5">
                        <div className="h-3 w-32 rounded bg-pal-amethyst/20 dark:bg-pal-lilac/15" />
                        <div className="h-5 w-11/12 rounded bg-pal-amethyst/20 dark:bg-pal-lilac/15" />
                        <div className="h-4 w-3/4 rounded bg-pal-amethyst/12 dark:bg-pal-lilac/10" />
                      </div>
                      <div className="h-24 w-28 rounded-xl bg-pal-lilac/40 dark:bg-pal-amethyst/20 shrink-0" />
                    </div>
                  ))}
                </div>
              ) : library.feeds.length === 0 ? null : filteredArticles.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 p-10 text-center">
                  <h2 className="font-editorial text-xl font-semibold text-pal-deep dark:text-pal-mist">
                    Nessun articolo trovato
                  </h2>
                  <p className="mt-2 text-sm text-pal-muted dark:text-pal-lilac">
                    Prova a cambiare filtro o a rimuovere la ricerca.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('Tutti');
                      setSelectedSourceId(null);
                      setSearchQuery('');
                    }}
                    className="mt-4 px-4 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-sm font-medium text-pal-mist dark:text-pal-dark-bg transition-colors"
                  >
                    Mostra tutto
                  </button>
                </div>
              ) : (
                /* Discover Stream: 1 Lead Card + Compact Preview Cards */
                <div className="space-y-4">
                  <DiscoverCard
                    article={filteredArticles[0]}
                    variant="lead"
                    paletteIndex={3}
                    onOpen={setReaderArticle}
                    onExternalRead={readingStats.recordExternalOpen}
                    onFilterSource={handleFilterSource}
                  />

                  {filteredArticles.slice(1).map((article, idx) => (
                    <DiscoverCard
                      key={article.articleKey}
                      article={article}
                      variant="compact"
                      paletteIndex={idx}
                      onOpen={setReaderArticle}
                      onExternalRead={readingStats.recordExternalOpen}
                      onFilterSource={handleFilterSource}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeView === 'sites' && (
          <SitesView
            feeds={library.feeds}
            feedStatuses={feedStatuses}
            allCategories={library.allCategories}
            customCategories={library.customCategories}
            needsAuth={library.needsAuth}
            driveFileId={library.driveFileId}
            onAddCustomCategory={library.addCustomCategory}
            onRemoveCustomCategory={library.removeCustomCategory}
            onUpdateCategory={library.requestUpdateCategory}
            onToggleFeed={library.requestToggleFeed}
            onRemoveFeed={library.requestRemoveFeed}
            onDeleteAllFromDrive={library.requestDeleteAllFromDrive}
            proposedSitesBlock={proposedSitesBlock}
          />
        )}
        {activeView === 'settings' && (
          <SettingsView
            sessions={readingStats.sessions}
            allTimeSummary={readingStats.allTimeStats}
            trackingEnabled={readingStats.trackingEnabled}
            onToggleTracking={readingStats.setTrackingEnabled}
            onClearStats={readingStats.clearStats}
            feeds={library.feeds}
            articles={articles}
            loadingFeeds={loadingFeeds}
            onRefreshFeeds={() => fetchAllFeeds(true)}
            onOpenArticle={setReaderArticle}
            theme={library.theme}
            onSetTheme={library.setTheme}
            colorPalette={library.colorPalette}
            onSetColorPalette={library.setColorPalette}
            textSize={library.textSize}
            onSetTextSize={library.setTextSize}
            fontPreset={library.fontPreset}
            onSetFontPreset={library.setFontPreset}
            onOpenFeedView={handleOpenFeedView}
            googleSyncControl={googleSyncControl}
          />
        )}
      </main>

      {/* Bottom Navigation Bar: Feed, Siti, Impostazioni + icon-only Add button */}
      <nav
        aria-label="Navigazione principale"
        className="fixed bottom-0 inset-x-0 z-30 bg-pal-mist/95 dark:bg-pal-dark-bg/95 backdrop-blur-md border-t border-pal-lilac/65 dark:border-pal-amethyst/25 safe-pb safe-px"
      >
        <div className="max-w-lg mx-auto grid grid-cols-[1fr_1fr_1fr_auto] h-16 px-3 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveView('feed')}
            className={`flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              activeView === 'feed'
                ? 'text-pal-royal dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-royal/55'
                : 'text-pal-muted dark:text-pal-lilac/75 hover:text-pal-deep dark:hover:text-pal-mist'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span>Feed</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('sites')}
            className={`flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              activeView === 'sites'
                ? 'text-pal-royal dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-royal/55'
                : 'text-pal-muted dark:text-pal-lilac/75 hover:text-pal-deep dark:hover:text-pal-mist'
            }`}
          >
            <Rss className="w-5 h-5" />
            <span>Siti</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className={`flex flex-col items-center justify-center min-h-[46px] rounded-xl gap-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
              activeView === 'settings'
                ? 'text-pal-royal dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-royal/55'
                : 'text-pal-muted dark:text-pal-lilac/75 hover:text-pal-deep dark:hover:text-pal-mist'
            }`}
          >
            <SlidersHorizontal className="w-5 h-5" />
            <span>Impostazioni</span>
          </button>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            aria-label="Aggiungi sito"
            title="Aggiungi sito"
            className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg shadow-xs transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </nav>

      {/* Modals */}
      <AddSiteModal
        open={addModalOpen}
        existingFeeds={library.feeds}
        categories={library.allCategories}
        isDriveConnected={!library.needsAuth}
        onClose={() => setAddModalOpen(false)}
        onRequestAddFeed={library.requestAddFeed}
      />

      <ReaderDrawer
        article={readerArticle}
        onClose={() => setReaderArticle(null)}
        onReadingComplete={handleReadingComplete}
        onExternalRead={readingStats.recordExternalOpen}
      />

      <ConfirmDriveModal
        pending={library.pendingConfirmation}
        busy={library.confirmBusy}
        error={library.confirmError}
        onCancel={library.cancelPendingConfirmation}
        onConfirm={library.executePendingConfirmation}
      />
    </div>
  );
}
