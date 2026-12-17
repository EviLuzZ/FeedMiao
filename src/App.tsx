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
  getSwatchByIndex,
  getSwatchForCategory,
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
      <div className="min-h-screen flex items-center justify-center bg-[#FFFDF8] dark:bg-[#14131B] text-[#1F1D2B] dark:text-[#F5F3FA]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-[#1F1D2B] dark:text-[#DBD0FA]" />
          <span className="text-sm text-[#59536B] dark:text-[#B9B3CB]">
            Verifica sessione Google…
          </span>
        </div>
      </div>
    );
  }

  // --- 2. Signed-Out Connect Screen (No fake/mocked Workspace data) ---
  if (library.needsAuth) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FFFDF8] dark:bg-[#14131B] text-[#1F1D2B] dark:text-[#F5F3FA]">
        <div className="h-1.5 w-full pastel-ribbon" aria-hidden="true" />

        <header className="border-b border-[#E9E2D4] dark:border-white/10 bg-[#FFFDF8]/90 dark:bg-[#14131B]/90 backdrop-blur-md">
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
              className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-[#1D1B26] border border-[#E5DEC9] dark:border-white/12 text-[#464158] dark:text-[#D5CFE5] hover:bg-[#FFF0AA]/40 dark:hover:bg-[#DBD0FA]/15 transition-colors"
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
          <div className="max-w-2xl w-full space-y-8">
            <div className="overflow-hidden rounded-3xl bg-white dark:bg-[#1D1B26] border border-[#DBD0FA]/90 dark:border-[#DBD0FA]/20 shadow-xs">
              <div className="p-8 sm:p-10 text-center bg-gradient-to-b from-[#DBD0FA]/22 via-[#FFFDF8] to-white dark:from-[#DBD0FA]/[0.08] dark:via-[#1D1B26] dark:to-[#1D1B26]">
                <p className="text-xs font-medium text-[#59536B] dark:text-[#B9B3CB]">
                  Raccolta RSS in stile Discover · Sincronizzata con Google Drive
                </p>
                <h1 className="mt-3 font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1F1D2B] dark:text-[#F5F3FA]">
                  I tuoi siti preferiti, sempre in memoria su ogni dispositivo
                </h1>
                <p className="mt-4 text-[15px] leading-relaxed text-[#4E4863] dark:text-[#C4BED6] max-w-lg mx-auto">
                  Sfoglia raccoglie i feed RSS dei siti che scegli con una piccola anteprima in stile Discover. Nessun database esterno: l’elenco dei tuoi siti viene salvato nel tuo spazio privato su Google Drive.
                </p>

                {library.authNotice && (
                  <div
                    role="alert"
                    className="mt-6 rounded-xl bg-[#FFD0A7]/45 dark:bg-[#FFD0A7]/15 border border-[#F3B885] dark:border-[#FFD0A7]/35 px-4 py-3 text-sm text-[#1F1D2B] dark:text-[#FFE7D0] max-w-md mx-auto"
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

                <p className="mt-4 text-xs text-[#59536B] dark:text-[#A6A0B8]">
                  L’app accede esclusivamente al proprio file di configurazione nascosto ({SYNC_FILENAME}) su Google Drive, mai ai tuoi file personali.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl p-5 border bg-[#FFF0AA]/35 border-[#F0DC7A]/70 dark:bg-[#FFF0AA]/[0.07] dark:border-[#FFF0AA]/20 space-y-1.5">
                <p className="text-xs font-mono text-[#59536B] dark:text-[#FFF0AA]/80">
                  01
                </p>
                <h2 className="font-editorial text-base font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]">
                  Qualsiasi sito web
                </h2>
                <p className="text-sm leading-relaxed text-[#464158] dark:text-[#C4BED6]">
                  Scrivi il dominio di un sito o incolla il link RSS: il feed viene trovato in automatico.
                </p>
              </div>

              <div className="rounded-2xl p-5 border bg-[#FCB5B8]/28 border-[#F29BA0]/65 dark:bg-[#FCB5B8]/[0.07] dark:border-[#FCB5B8]/20 space-y-1.5">
                <p className="text-xs font-mono text-[#59536B] dark:text-[#FCB5B8]/80">
                  02
                </p>
                <h2 className="font-editorial text-base font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]">
                  Piccola anteprima
                </h2>
                <p className="text-sm leading-relaxed text-[#464158] dark:text-[#C4BED6]">
                  Titolo, immagine e breve riassunto in stile Discover, con accesso diretto all’articolo originale.
                </p>
              </div>

              <div className="rounded-2xl p-5 border bg-[#B9EDFF]/32 border-[#93DCFA]/75 dark:bg-[#B9EDFF]/[0.07] dark:border-[#B9EDFF]/20 space-y-1.5">
                <p className="text-xs font-mono text-[#59536B] dark:text-[#B9EDFF]/80">
                  03
                </p>
                <h2 className="font-editorial text-base font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]">
                  Senza database
                </h2>
                <p className="text-sm leading-relaxed text-[#464158] dark:text-[#C4BED6]">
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
    <div className="min-h-screen bg-[#FFFDF8] dark:bg-[#14131B] text-[#1F1D2B] dark:text-[#F5F3FA] pb-20 md:pb-12">
      {/* Signature 5-Color Pastel Ribbon */}
      <div className="h-1.5 w-full pastel-ribbon sticky top-0 z-40" aria-hidden="true" />

      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-1.5 z-30 bg-[#FFFDF8]/92 dark:bg-[#14131B]/92 backdrop-blur-md border-b border-[#EAE3D5] dark:border-white/10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveView('feed');
              setSelectedSourceId(null);
              setSelectedCategory('Tutti');
            }}
            className="font-editorial text-2xl font-semibold tracking-tight text-[#1F1D2B] dark:text-[#F5F3FA] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1F1D2B] dark:focus-visible:outline-[#DBD0FA] rounded-md"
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
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#1F1D2B] dark:focus-visible:outline-[#DBD0FA] ${
                    active
                      ? 'text-[#1F1D2B] dark:text-[#F5F3FA]'
                      : 'text-[#666078] dark:text-[#A8A2BC] hover:text-[#1F1D2B] dark:hover:text-[#F5F3FA]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'sites' && library.feeds.length > 0 && (
                    <span className="ml-1.5 text-xs font-mono tabular-nums text-[#7C7590] dark:text-[#9892AC]">
                      {library.feeds.length}
                    </span>
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[19px] h-[3px] rounded-full bg-[#FCB5B8] dark:bg-[#DBD0FA]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#DBD0FA] hover:bg-[#CEC0F8] border border-[#C5B4F4] text-[#1F1D2B] text-sm font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F1D2B] dark:focus-visible:outline-[#DBD0FA]"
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
            className="mb-6 rounded-2xl bg-[#FCB5B8]/35 dark:bg-[#FCB5B8]/15 border border-[#F29BA0] dark:border-[#FCB5B8]/35 p-4 flex items-center justify-between gap-4"
          >
            <p className="text-sm text-[#1F1D2B] dark:text-[#FFD6D8]">
              {library.driveError}
            </p>
            <button
              type="button"
              onClick={library.reloadFromDrive}
              className="px-3.5 py-1.5 rounded-lg bg-[#1F1D2B] dark:bg-[#FCB5B8] text-white dark:text-[#1F1D2B] text-xs font-semibold whitespace-nowrap shrink-0"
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
                  <p className="text-xs font-medium text-[#59536B] dark:text-[#B1ABC4]">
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
                  <h1 className="mt-1 font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-[#1F1D2B] dark:text-[#F5F3FA]">
                    {selectedSourceObj ? selectedSourceObj.name : 'Il tuo feed'}
                  </h1>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-52">
                    <Search
                      className="w-4 h-4 text-[#7A748D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cerca nei titoli…"
                      aria-label="Cerca tra gli articoli"
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-[#1D1B26] border border-[#E6DFD0] dark:border-white/12 text-sm text-[#1F1D2B] dark:text-[#F5F3FA] placeholder:text-[#86809A] focus:outline-none focus:ring-2 focus:ring-[#DBD0FA]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => fetchAllFeeds(true)}
                    disabled={loadingFeeds || enabledFeeds.length === 0}
                    aria-label="Aggiorna feed RSS"
                    title="Aggiorna feed"
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-[#1D1B26] border border-[#E6DFD0] dark:border-white/12 text-[#464158] dark:text-[#D5CFE5] hover:bg-[#B9EDFF]/40 dark:hover:bg-[#B9EDFF]/15 disabled:opacity-50 transition-colors"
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
                    className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-[#1D1B26] border border-[#E6DFD0] dark:border-white/12 text-[#464158] dark:text-[#D5CFE5] hover:bg-[#FFF0AA]/50 dark:hover:bg-[#FFF0AA]/15 transition-colors"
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
                            : 'bg-white dark:bg-[#1D1B26] border border-[#E8E1D3] dark:border-white/12 text-[#4D4761] dark:text-[#C7C2D6] hover:bg-[#FFF0AA]/30 dark:hover:bg-white/10'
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FCB5B8] border border-[#F0979C] text-[#1F1D2B] text-xs font-semibold whitespace-nowrap shrink-0"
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
                  className="rounded-2xl bg-[#FCB5B8]/35 dark:bg-[#FCB5B8]/15 border border-[#F29BA0] dark:border-[#FCB5B8]/35 p-4 flex items-center justify-between gap-4"
                >
                  <p className="text-sm text-[#1F1D2B] dark:text-[#FFD6D8]">
                    {fetchError}
                  </p>
                  <button
                    type="button"
                    onClick={() => fetchAllFeeds(true)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#1F1D2B] dark:bg-[#FCB5B8] text-white dark:text-[#1F1D2B] text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Riprova
                  </button>
                </div>
              )}

              {/* Loading Skeletons (Drive load or RSS fetch) */}
              {library.driveLoading || (loadingFeeds && articles.length === 0) ? (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-[#DBD0FA]/20 dark:bg-[#1D1B26] border border-[#DBD0FA]/50 dark:border-white/10 overflow-hidden animate-pulse">
                    <div className="aspect-[16/9] bg-[#DBD0FA]/35 dark:bg-white/5" />
                    <div className="p-6 space-y-3">
                      <div className="h-3 w-36 rounded bg-[#DBD0FA]/50 dark:bg-white/10" />
                      <div className="h-6 w-4/5 rounded bg-[#DBD0FA]/50 dark:bg-white/10" />
                      <div className="h-4 w-full rounded bg-[#DBD0FA]/30 dark:bg-white/5" />
                    </div>
                  </div>
                  {[0, 1, 2].map((n) => (
                    <div
                      key={n}
                      className={`rounded-2xl border p-5 flex items-center justify-between gap-4 animate-pulse ${getSwatchByIndex(n).cardClass}`}
                    >
                      <div className="flex-1 space-y-2.5">
                        <div className="h-3 w-32 rounded bg-black/10 dark:bg-white/10" />
                        <div className="h-5 w-11/12 rounded bg-black/10 dark:bg-white/10" />
                        <div className="h-4 w-3/4 rounded bg-black/5 dark:bg-white/5" />
                      </div>
                      <div className="h-24 w-28 rounded-xl bg-black/10 dark:bg-white/10 shrink-0" />
                    </div>
                  ))}
                </div>
              ) : library.feeds.length === 0 ? (
                /* Real Empty State on First Connect */
                <div className="rounded-2xl bg-white dark:bg-[#1D1B26] border border-[#FFD0A7]/80 dark:border-[#FFD0A7]/25 p-8 sm:p-10 space-y-6">
                  <div className="text-center max-w-md mx-auto">
                    <h2 className="font-editorial text-2xl font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]">
                      Nessun sito ancora in memoria
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#59536B] dark:text-[#B9B3CB]">
                      Aggiungi un sito web che ti piace oppure scegli tra quelli qui sotto: verrà salvato sul tuo Google Drive e sincronizzato su tutti i dispositivi.
                    </p>
                    <button
                      type="button"
                      onClick={() => setAddModalOpen(true)}
                      className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DBD0FA] hover:bg-[#CEC0F8] border border-[#C5B4F4] text-sm font-semibold text-[#1F1D2B] transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Inserisci un sito web</span>
                    </button>
                  </div>

                  <div className="pt-6 border-t border-[#EEE7DA] dark:border-white/10">
                    <p className="text-xs font-medium text-[#59536B] dark:text-[#B1ABC4] mb-3">
                      Oppure aggiungi rapidamente un sito consigliato:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {SUGGESTED_FEEDS.slice(0, 6).map((site, idx) => (
                        <button
                          key={site.id}
                          type="button"
                          onClick={() => library.requestAddFeed(site)}
                          className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors ${getSwatchByIndex(idx).cardClass}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <SourceFavicon
                              src={site.faviconUrl}
                              name={site.name}
                              size="md"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#1F1D2B] dark:text-[#F5F3FA] truncate">
                                {site.name}
                              </p>
                              <p className="text-xs text-[#59536B] dark:text-[#B9B3CB]">
                                {site.category}
                              </p>
                            </div>
                          </div>
                          <Plus className="w-4 h-4 text-[#464158] dark:text-[#D5CFE5] shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : filteredArticles.length === 0 ? (
                <div className="rounded-2xl bg-[#FFF0AA]/30 dark:bg-[#1D1B26] border border-[#F0DC7A]/70 dark:border-white/12 p-10 text-center">
                  <h2 className="font-editorial text-xl font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]">
                    Nessun articolo trovato
                  </h2>
                  <p className="mt-2 text-sm text-[#59536B] dark:text-[#B9B3CB]">
                    Prova a cambiare filtro o a rimuovere la ricerca.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('Tutti');
                      setSelectedSourceId(null);
                      setSearchQuery('');
                    }}
                    className="mt-4 px-4 py-2 rounded-xl bg-white dark:bg-white/10 border border-[#E6DFD0] dark:border-white/15 text-sm font-medium text-[#1F1D2B] dark:text-[#F5F3FA]"
                  >
                    Mostra tutto
                  </button>
                </div>
              ) : (
                /* Discover Stream: 1 Lead Card + Compact Preview Cards cycling through the 5 pastel swatches */
                <div className="space-y-4">
                  <DiscoverCard
                    article={filteredArticles[0]}
                    variant="lead"
                    paletteIndex={3}
                    onOpen={setReaderArticle}
                    onFilterSource={(id) => {
                      setSelectedSourceId(id);
                      setSelectedCategory('Tutti');
                    }}
                  />

                  {filteredArticles.slice(1).map((article, idx) => (
                    <DiscoverCard
                      key={article.articleKey}
                      article={article}
                      variant="compact"
                      paletteIndex={idx}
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

            {/* Right Sticky Sidebar: Google Drive Sync (Sky Aqua) + Saved Sites (Butter Yellow) */}
            <aside className="space-y-5 lg:sticky lg:top-24">
              {/* Google Drive Sync Card — Sky Aqua tint */}
              <div className="rounded-2xl bg-[#B9EDFF]/30 dark:bg-[#B9EDFF]/[0.07] border border-[#93DCFA]/75 dark:border-[#B9EDFF]/22 p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1F1D2B] dark:text-[#F5F3FA] truncate">
                      {library.user?.displayName || 'Account Google'}
                    </p>
                    <p className="text-xs text-[#4D4761] dark:text-[#B9B3CB] truncate">
                      {library.user?.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={library.signOut}
                    title="Disconnetti account Google"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/75 dark:bg-white/10 border border-[#93DCFA]/60 dark:border-white/15 text-xs font-medium text-[#1F1D2B] dark:text-[#F5F3FA] hover:bg-white dark:hover:bg-white/15 transition-colors shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Esci</span>
                  </button>
                </div>

                <div className="pt-3 border-t border-[#93DCFA]/45 dark:border-white/10 flex items-center justify-between gap-2 text-xs text-[#464158] dark:text-[#C4BED6]">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Cloud className="w-3.5 h-3.5 text-[#1F1D2B] dark:text-[#B9EDFF] shrink-0" />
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
                    className="font-semibold text-[#1F1D2B] dark:text-[#B9EDFF] hover:underline shrink-0"
                  >
                    Ricarica
                  </button>
                </div>
              </div>

              {/* Saved Sites Quick List — Butter Yellow tint */}
              <div className="rounded-2xl bg-[#FFF0AA]/28 dark:bg-[#FFF0AA]/[0.06] border border-[#F0DC7A]/70 dark:border-[#FFF0AA]/20 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-editorial text-base font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]">
                    I tuoi siti
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView('sites')}
                    className="text-xs font-semibold text-[#1F1D2B] dark:text-[#FFF0AA] hover:underline"
                  >
                    Gestisci
                  </button>
                </div>

                {library.feeds.length === 0 ? (
                  <p className="mt-3 text-xs text-[#59536B] dark:text-[#B9B3CB]">
                    Nessun sito aggiunto. I siti che inserisci saranno salvati sul tuo Google Drive.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#EBD56E]/45 dark:divide-white/10">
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
                                ? 'text-[#1F1D2B] dark:text-[#FFF0AA] font-bold underline decoration-[#FCB5B8] decoration-2 underline-offset-4'
                                : feed.enabled
                                  ? 'text-[#1F1D2B] dark:text-[#EAE6F5] hover:opacity-75'
                                  : 'text-[#878099] dark:text-[#7C768F] line-through'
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
                              <span className="text-xs font-mono tabular-nums text-[#59536B] dark:text-[#B1ABC4]">
                                {count}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => library.requestRemoveFeed(feed)}
                              aria-label={`Rimuovi ${feed.name}`}
                              title="Rimuovi sito"
                              className="inline-flex items-center justify-center min-h-[30px] min-w-[30px] rounded-lg text-[#666078] dark:text-[#A8A2BC] hover:text-[#1F1D2B] hover:bg-[#FCB5B8]/60 dark:hover:bg-[#FCB5B8]/25 dark:hover:text-[#FCB5B8] transition-colors"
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
                  className="mt-4 w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-white/75 dark:bg-white/8 hover:bg-white dark:hover:bg-white/14 border border-[#EBD56E]/75 dark:border-[#FFF0AA]/25 text-xs font-semibold text-[#1F1D2B] dark:text-[#F5F3FA] transition-colors"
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
                <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]">
                  I miei siti
                </h1>
                <p className="mt-1 text-sm text-[#59536B] dark:text-[#B9B3CB]">
                  Elenco sincronizzato nel file {SYNC_FILENAME} del tuo Google Drive.
                </p>
              </div>

              <div className="flex items-center gap-2">
                {library.driveFileId && (
                  <button
                    type="button"
                    onClick={library.requestDeleteAllFromDrive}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FCB5B8]/35 hover:bg-[#FCB5B8]/55 border border-[#F29BA0] dark:bg-[#FCB5B8]/15 dark:border-[#FCB5B8]/35 text-xs font-semibold text-[#1F1D2B] dark:text-[#FCB5B8] transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Svuota su Drive</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#DBD0FA] hover:bg-[#CEC0F8] border border-[#C5B4F4] text-xs font-semibold text-[#1F1D2B] transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Aggiungi sito</span>
                </button>
              </div>
            </div>

            {library.feeds.length === 0 ? (
              <div className="rounded-2xl bg-[#FFD0A7]/28 dark:bg-[#1D1B26] border border-[#F3B885]/70 dark:border-white/12 p-10 text-center">
                <h2 className="font-editorial text-xl font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]">
                  Nessun sito salvato
                </h2>
                <p className="mt-2 text-sm text-[#59536B] dark:text-[#B9B3CB]">
                  Aggiungi il primo sito web per creare il tuo elenco su Google Drive.
                </p>
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DBD0FA] hover:bg-[#CEC0F8] border border-[#C5B4F4] text-sm font-semibold text-[#1F1D2B]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Aggiungi sito</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {library.feeds.map((feed, idx) => {
                  const status = feedStatuses[feed.id];
                  const safeSite = isSafeHttpUrl(feed.siteUrl) ? feed.siteUrl : '#';
                  const swatch = getSwatchByIndex(idx);
                  return (
                    <div
                      key={feed.id}
                      className={`rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 transition-colors ${swatch.cardClass}`}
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
                            <h3 className="text-sm font-semibold text-[#1F1D2B] dark:text-[#F5F3FA] truncate">
                              {feed.name}
                            </h3>
                            <a
                              href={safeSite}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Apri ${feed.name}`}
                              className="text-[#59536B] dark:text-[#B9B3CB] hover:text-[#1F1D2B] dark:hover:text-white shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                          <p className="mt-0.5 text-xs text-[#59536B] dark:text-[#B1ABC4] truncate">
                            {feed.url}
                          </p>
                          {status && feed.enabled && (
                            <p className="mt-1 text-xs text-[#464158] dark:text-[#C7C2D6]">
                              {status.ok ? (
                                <span className="font-mono tabular-nums">
                                  {status.count} articoli caricati
                                </span>
                              ) : (
                                <span className="text-[#9E2A3B] dark:text-[#FCB5B8] font-medium">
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
                          className="h-9 px-2.5 rounded-lg bg-white/85 dark:bg-[#1D1B26] border border-black/10 dark:border-white/15 text-xs font-medium text-[#1F1D2B] dark:text-[#F5F3FA] focus:outline-none focus:ring-2 focus:ring-[#DBD0FA]"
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
                          className={`h-9 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            feed.enabled
                              ? 'bg-[#1F1D2B] dark:bg-[#F5F3FA] text-white dark:text-[#1F1D2B]'
                              : 'bg-white/75 dark:bg-white/10 text-[#59536B] dark:text-[#C7C2D6]'
                          }`}
                        >
                          {feed.enabled ? 'Attivo' : 'In pausa'}
                        </button>

                        <button
                          type="button"
                          onClick={() => library.requestRemoveFeed(feed)}
                          aria-label={`Rimuovi ${feed.name}`}
                          title="Rimuovi sito"
                          className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg text-[#59536B] dark:text-[#B9B3CB] hover:text-[#1F1D2B] hover:bg-[#FCB5B8]/65 dark:hover:bg-[#FCB5B8]/25 dark:hover:text-[#FCB5B8] transition-colors"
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
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FFFDF8]/95 dark:bg-[#14131B]/95 backdrop-blur-md border-t border-[#EAE3D5] dark:border-white/10 grid grid-cols-2 h-15"
      >
        <button
          type="button"
          onClick={() => setActiveView('feed')}
          className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[11px] font-semibold transition-colors ${
            activeView === 'feed'
              ? 'text-[#1F1D2B] dark:text-[#DBD0FA] bg-[#DBD0FA]/35 dark:bg-[#DBD0FA]/12'
              : 'text-[#666078] dark:text-[#A8A2BC]'
          }`}
        >
          <Compass className="w-5 h-5" />
          <span>Feed</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('sites')}
          className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[11px] font-semibold transition-colors ${
            activeView === 'sites'
              ? 'text-[#1F1D2B] dark:text-[#FFD0A7] bg-[#FFD0A7]/35 dark:bg-[#FFD0A7]/12'
              : 'text-[#666078] dark:text-[#A8A2BC]'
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
