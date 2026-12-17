import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  Compass,
  ExternalLink,
  Loader2,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { AddSiteModal } from './components/AddSiteModal';
import { SourceFavicon } from './components/ArticleImage';
import { ConfirmDriveModal } from './components/ConfirmDriveModal';
import { DiscoverCard } from './components/DiscoverCard';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { ReaderDrawer } from './components/ReaderDrawer';
import { useFeedLibrary } from './hooks/useFeedLibrary';
import { apiUrl } from './lib/api';
import { SYNC_FILENAME } from './lib/driveSync';
import {
  CATEGORIES,
  formatRelativeTimeIt,
  isSafeHttpUrl,
  SUGGESTED_FEEDS,
  type ActiveView,
  type Article,
  type FeedFetchStatus,
} from './types/feed';

export default function App() {
  const library = useFeedLibrary();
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

  const fetchAllFeeds = useCallback(
    async (forceRefresh = false) => {
      if (enabledFeeds.length === 0) {
        setArticles([]);
        setFeedStatuses({});
        setLoadingFeeds(false);
        setFetchError(null);
        return;
      }

      setLoadingFeeds(true);
      setFetchError(null);
      try {
        const res = await fetch(apiUrl('/api/rss/batch'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            feeds: enabledFeeds.map((f) => ({
              id: f.id,
              url: f.url,
              name: f.name,
              siteUrl: f.siteUrl,
              category: f.category,
              faviconUrl: f.faviconUrl,
            })),
            forceRefresh,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Impossibile aggiornare i feed RSS.');
        }

        setArticles(Array.isArray(data.articles) ? data.articles : []);
        const statusMap: Record<string, FeedFetchStatus> = {};
        if (Array.isArray(data.feedStatuses)) {
          for (const st of data.feedStatuses as FeedFetchStatus[]) {
            statusMap[st.feedId] = st;
          }
        }
        setFeedStatuses(statusMap);
        setLastUpdated(data.fetchedAt || new Date().toISOString());
      } catch (err) {
        setFetchError(
          err instanceof Error
            ? err.message
            : 'Errore di rete durante il caricamento dei feed RSS.'
        );
      } finally {
        setLoadingFeeds(false);
      }
    },
    [enabledFeeds]
  );

  useEffect(() => {
    if (library.needsAuth || library.driveLoading) return;
    fetchAllFeeds(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library.needsAuth, library.driveLoading, enabledFeedsSignature]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const f of enabledFeeds) {
      if (f.category) set.add(f.category);
    }
    return Array.from(set);
  }, [enabledFeeds]);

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

  // --- 1. Auth Checking Spinner ---
  if (library.isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FA] dark:bg-[#0D0F12] text-zinc-900 dark:text-zinc-100">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-blue-700 dark:text-blue-400" />
          <span className="text-sm text-zinc-500 dark:text-zinc-400">
            Verifica sessione Google…
          </span>
        </div>
      </div>
    );
  }

  // --- 2. Signed-Out Connect Screen (No fake/mocked Workspace data) ---
  if (library.needsAuth) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F8F9FA] dark:bg-[#0D0F12] text-zinc-900 dark:text-zinc-100">
        <header className="border-b border-zinc-200/80 dark:border-zinc-800/90 bg-white/90 dark:bg-[#12151A]/90 backdrop-blur-md">
          <div className="max-w-[1100px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
            <span className="font-editorial text-2xl font-semibold tracking-tight whitespace-nowrap shrink-0">
              Sfoglia
            </span>
            <button
              type="button"
              onClick={() =>
                library.setTheme(library.theme === 'dark' ? 'light' : 'dark')
              }
              aria-label={
                library.theme === 'dark'
                  ? 'Passa al tema chiaro'
                  : 'Passa al tema scuro'
              }
              className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              {library.theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-6 py-12">
          <div className="max-w-2xl w-full space-y-10">
            <div className="rounded-3xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 p-8 sm:p-10 text-center">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Raccolta RSS in stile Discover · Sincronizzata con Google Drive
              </p>
              <h1 className="mt-3 font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                I tuoi siti preferiti, sempre in memoria su ogni dispositivo
              </h1>
              <p className="mt-4 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-lg mx-auto">
                Sfoglia raccoglie i feed RSS dei siti che scegli con una piccola anteprima in stile Discover. Nessun database esterno: l’elenco dei tuoi siti viene salvato nel tuo spazio privato su Google Drive.
              </p>

              {library.authNotice && (
                <div
                  role="alert"
                  className="mt-6 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-4 py-3 text-sm text-amber-800 dark:text-amber-200 max-w-md mx-auto"
                >
                  {library.authNotice}
                </div>
              )}

              <div className="mt-7 flex justify-center">
                <GoogleSignInButton
                  onClick={library.signIn}
                  disabled={library.isLoggingIn}
                />
              </div>

              <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">
                L’app accede esclusivamente al proprio file di configurazione nascosto ({SYNC_FILENAME}) su Google Drive, mai ai tuoi file personali.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 px-2">
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500">
                  01
                </p>
                <h2 className="font-editorial text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Qualsiasi sito web
                </h2>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Scrivi il dominio di un sito o incolla il link RSS: il feed viene trovato in automatico.
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500">
                  02
                </p>
                <h2 className="font-editorial text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Piccola anteprima
                </h2>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Titolo, immagine e breve riassunto in stile Discover, con accesso diretto all’articolo originale.
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500">
                  03
                </p>
                <h2 className="font-editorial text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Senza database
                </h2>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Collega l’account Google e ritrova subito i tuoi siti quando cambi smartphone o computer.
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // --- 3. Authenticated Workspace ---
  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0D0F12] text-zinc-900 dark:text-zinc-100 pb-20 md:pb-12">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#12151A]/95 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800/90">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveView('feed');
              setSelectedSourceId(null);
              setSelectedCategory('Tutti');
            }}
            className="font-editorial text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded-md"
          >
            Sfoglia
          </button>

          <nav
            aria-label="Navigazione principale"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {(
              [
                { id: 'feed', label: 'Feed' },
                { id: 'sites', label: 'I miei siti' },
              ] as Array<{ id: ActiveView; label: string }>
            ).map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                    active
                      ? 'text-zinc-900 dark:text-zinc-50'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'sites' && library.feeds.length > 0 && (
                    <span className="ml-1.5 text-xs font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                      {library.feeds.length}
                    </span>
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[19px] h-0.5 bg-blue-700 dark:bg-blue-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Plus className="w-4 h-4" />
            <span>Aggiungi sito</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        {library.driveError && (
          <div
            role="alert"
            className="mb-6 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 p-4 flex items-center justify-between gap-4"
          >
            <p className="text-sm text-red-700 dark:text-red-300">
              {library.driveError}
            </p>
            <button
              type="button"
              onClick={library.reloadFromDrive}
              className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              Riprova
            </button>
          </div>
        )}

        {activeView === 'feed' && (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-8 items-start">
            {/* Main Discover RSS Feed Stream */}
            <div className="min-w-0 space-y-5">
              {/* Utility Bar */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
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
                  <h1 className="mt-1 font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                    {selectedSourceObj ? selectedSourceObj.name : 'Il tuo feed'}
                  </h1>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-52">
                    <Search
                      className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cerca nei titoli…"
                      aria-label="Cerca tra gli articoli"
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-[#16191F] border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => fetchAllFeeds(true)}
                    disabled={loadingFeeds || enabledFeeds.length === 0}
                    aria-label="Aggiorna feed RSS"
                    title="Aggiorna feed"
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-[#16191F] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${loadingFeeds ? 'animate-spin' : ''}`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      library.setTheme(library.theme === 'dark' ? 'light' : 'dark')
                    }
                    aria-label={
                      library.theme === 'dark'
                        ? 'Passa al tema chiaro'
                        : 'Passa al tema scuro'
                    }
                    title={
                      library.theme === 'dark' ? 'Tema chiaro' : 'Tema scuro'
                    }
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-[#16191F] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                  >
                    {library.theme === 'dark' ? (
                      <Sun className="w-4 h-4" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Category Filter Row */}
              {availableCategories.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {['Tutti', ...availableCategories].map((cat) => {
                    const active = selectedCategory === cat && !selectedSourceId;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat);
                          setSelectedSourceId(null);
                        }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                            : 'bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100'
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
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
                  className="rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 p-4 flex items-center justify-between gap-4"
                >
                  <p className="text-sm text-red-700 dark:text-red-300">
                    {fetchError}
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchAllFeeds(true)}
                    className="px-3.5 py-1.5 rounded-lg bg-red-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    Riprova
                  </button>
                </div>
              )}

              {/* Loading Skeletons (Drive load or RSS fetch) */}
              {library.driveLoading || (loadingFeeds && articles.length === 0) ? (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 overflow-hidden animate-pulse">
                    <div className="aspect-[16/9] bg-zinc-200 dark:bg-zinc-800" />
                    <div className="p-6 space-y-3">
                      <div className="h-3 w-36 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="h-6 w-4/5 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="h-4 w-full rounded bg-zinc-100 dark:bg-zinc-800/70" />
                    </div>
                  </div>
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 p-5 flex items-center justify-between gap-4 animate-pulse"
                    >
                      <div className="flex-1 space-y-2.5">
                        <div className="h-3 w-32 rounded bg-zinc-200 dark:bg-zinc-800" />
                        <div className="h-5 w-11/12 rounded bg-zinc-200 dark:bg-zinc-800" />
                        <div className="h-4 w-3/4 rounded bg-zinc-100 dark:bg-zinc-800/70" />
                      </div>
                      <div className="h-24 w-28 rounded-xl bg-zinc-200 dark:bg-zinc-800 shrink-0" />
                    </div>
                  ))}
                </div>
              ) : library.feeds.length === 0 ? (
                /* Real Empty State on First Connect */
                <div className="rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 p-8 sm:p-10 space-y-6">
                  <div className="text-center max-w-md mx-auto">
                    <h2 className="font-editorial text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
                      Nessun sito ancora in memoria
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Aggiungi un sito web che ti piace oppure scegli tra quelli qui sotto: verrà salvato sul tuo Google Drive e sincronizzato su tutti i dispositivi.
                    </p>
                    <button
                      type="button"
                      onClick={() => setAddModalOpen(true)}
                      className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-sm font-medium text-white transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Inserisci un sito web</span>
                    </button>
                  </div>

                  <div className="pt-6 border-t border-zinc-200/80 dark:border-zinc-800">
                    <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-3">
                      Oppure aggiungi rapidamente un sito consigliato:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {SUGGESTED_FEEDS.slice(0, 6).map((site) => (
                        <button
                          key={site.id}
                          type="button"
                          onClick={() => library.requestAddFeed(site)}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-blue-600 dark:hover:border-blue-500 text-left transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SourceFavicon
                              src={site.faviconUrl}
                              name={site.name}
                              size="md"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {site.name}
                              </p>
                              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                                {site.category}
                              </p>
                            </div>
                          </div>
                          <Plus className="w-4 h-4 text-zinc-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : filteredArticles.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 p-10 text-center">
                  <h2 className="font-editorial text-xl font-semibold text-zinc-900 dark:text-zinc-100">
                    Nessun articolo trovato
                  </h2>
                  <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                    Prova a cambiare filtro o a rimuovere la ricerca.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('Tutti');
                      setSelectedSourceId(null);
                      setSearchQuery('');
                    }}
                    className="mt-4 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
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
                    onOpen={setReaderArticle}
                    onFilterSource={(id) => {
                      setSelectedSourceId(id);
                      setSelectedCategory('Tutti');
                    }}
                  />

                  {filteredArticles.slice(1).map((article) => (
                    <DiscoverCard
                      key={article.articleKey}
                      article={article}
                      variant="compact"
                      onOpen={setReaderArticle}
                      onFilterSource={(id) => {
                        setSelectedSourceId(id);
                        setSelectedCategory('Tutti');
                      }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Right Sticky Sidebar: Google Drive Sync + Saved Sites */}
            <aside className="space-y-5 lg:sticky lg:top-24">
              {/* Google Drive Sync Card */}
              <div className="rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {library.user?.displayName || 'Account Google'}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {library.user?.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={library.signOut}
                    title="Disconnetti account Google"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Esci</span>
                  </button>
                </div>

                <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Cloud className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                    <span className="truncate">
                      {library.lastSyncedAt
                        ? `Drive · ${formatRelativeTimeIt(library.lastSyncedAt)}`
                        : 'Google Drive collegato'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={library.reloadFromDrive}
                    disabled={library.driveLoading}
                    className="font-medium text-blue-700 dark:text-blue-400 hover:underline shrink-0"
                  >
                    Ricarica
                  </button>
                </div>
              </div>

              {/* Saved Sites Quick List */}
              <div className="rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-editorial text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    I tuoi siti
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView('sites')}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    Gestisci
                  </button>
                </div>

                {library.feeds.length === 0 ? (
                  <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                    Nessun sito aggiunto. I siti che inserisci saranno salvati sul tuo Google Drive.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800/80">
                    {library.feeds.map((feed) => {
                      const isSelected = selectedSourceId === feed.id;
                      const count = feedStatuses[feed.id]?.count;
                      return (
                        <div
                          key={feed.id}
                          className="py-2.5 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSourceId(isSelected ? null : feed.id);
                              setSelectedCategory('Tutti');
                            }}
                            className={`flex items-center gap-2.5 min-w-0 flex-1 text-left transition-colors ${
                              isSelected
                                ? 'text-blue-700 dark:text-blue-400 font-semibold'
                                : feed.enabled
                                  ? 'text-zinc-800 dark:text-zinc-200 hover:text-blue-700 dark:hover:text-blue-400'
                                  : 'text-zinc-400 dark:text-zinc-500 line-through'
                            }`}
                          >
                            <SourceFavicon
                              src={feed.faviconUrl}
                              name={feed.name}
                            />
                            <span className="text-sm truncate">{feed.name}</span>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {feed.enabled && typeof count === 'number' && (
                              <span className="text-xs font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                                {count}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => library.requestRemoveFeed(feed)}
                              aria-label={`Rimuovi ${feed.name}`}
                              title="Rimuovi sito"
                              className="inline-flex items-center justify-center min-h-[30px] min-w-[30px] rounded-lg text-zinc-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="mt-4 w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-blue-600 hover:text-blue-700 dark:hover:text-blue-400 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Aggiungi sito</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {activeView === 'sites' && (
          <section className="space-y-6 max-w-4xl">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-zinc-900 dark:text-zinc-50">
                  I miei siti
                </h1>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Elenco sincronizzato nel file {SYNC_FILENAME} del tuo Google Drive.
                </p>
              </div>

              <div className="flex items-center gap-2">
                {library.driveFileId && (
                  <button
                    type="button"
                    onClick={library.requestDeleteAllFromDrive}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Svuota su Drive</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Aggiungi sito</span>
                </button>
              </div>
            </div>

            {library.feeds.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 p-10 text-center">
                <h2 className="font-editorial text-xl font-semibold text-zinc-900 dark:text-zinc-100">
                  Nessun sito salvato
                </h2>
                <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                  Aggiungi il primo sito web per creare il tuo elenco su Google Drive.
                </p>
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-sm font-medium text-white"
                >
                  <Plus className="w-4 h-4" />
                  <span>Aggiungi sito</span>
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800 divide-y divide-zinc-200/80 dark:divide-zinc-800">
                {library.feeds.map((feed) => {
                  const status = feedStatuses[feed.id];
                  const safeSite = isSafeHttpUrl(feed.siteUrl) ? feed.siteUrl : '#';
                  return (
                    <div
                      key={feed.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5"
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div className="mt-0.5">
                          <SourceFavicon
                            src={feed.faviconUrl}
                            name={feed.name}
                            size="md"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {feed.name}
                            </h3>
                            <a
                              href={safeSite}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Apri ${feed.name}`}
                              className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                            {feed.url}
                          </p>
                          {status && feed.enabled && (
                            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                              {status.ok ? (
                                <span className="font-mono tabular-nums">
                                  {status.count} articoli caricati
                                </span>
                              ) : (
                                <span className="text-red-600 dark:text-red-400">
                                  {status.error || 'Feed non raggiungibile'}
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                        <select
                          aria-label={`Categoria per ${feed.name}`}
                          value={feed.category}
                          onChange={(e) =>
                            library.requestUpdateCategory(feed, e.target.value)
                          }
                          className="h-9 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          {CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => library.requestToggleFeed(feed)}
                          className={`h-9 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                            feed.enabled
                              ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {feed.enabled ? 'Attivo' : 'In pausa'}
                        </button>

                        <button
                          type="button"
                          onClick={() => library.requestRemoveFeed(feed)}
                          aria-label={`Rimuovi ${feed.name}`}
                          title="Rimuovi sito"
                          className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Navigazione mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#12151A]/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 h-15"
      >
        <button
          type="button"
          onClick={() => setActiveView('feed')}
          className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[11px] font-medium transition-colors ${
            activeView === 'feed'
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Compass className="w-5 h-5" />
          <span>Feed</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('sites')}
          className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[11px] font-medium transition-colors ${
            activeView === 'sites'
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Rss className="w-5 h-5" />
          <span>I miei siti</span>
        </button>
      </nav>

      {/* Modals */}
      <AddSiteModal
        open={addModalOpen}
        existingFeeds={library.feeds}
        onClose={() => setAddModalOpen(false)}
        onRequestAddFeed={library.requestAddFeed}
      />

      <ReaderDrawer
        article={readerArticle}
        onClose={() => setReaderArticle(null)}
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
