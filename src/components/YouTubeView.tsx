import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  Loader2,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { APP_ICON_URL, APP_NAME } from '../lib/appInfo';
import { fetchBatchFeeds } from '../lib/clientRss';
import {
  connectYouTubeAccount,
  fetchLatestVideosForChannels,
  fetchMyYouTubeProfile,
  fetchMyYouTubeSubscriptions,
  getCachedYouTubeEmail,
  getCachedYouTubeToken,
  isYouTubeUnauthorizedError,
  revokeAndClearYouTubeToken,
  subscribeYouTubeAuthClear,
  type YouTubeChannelProfile,
  type YouTubeSubscription,
  type YouTubeVideoItem,
} from '../lib/youtube';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
  type FeedSource,
} from '../types/feed';

interface YouTubeViewProps {
  youtubeFeeds: FeedSource[];
  savedKeySet: Set<string>;
  onToggleSave: (article: Article) => void;
  onAddManualChannel: () => void;
  onRemoveFeed: (feedId: string) => void;
  minimal?: boolean;
  showAppIcon?: boolean;
}

function GoogleIcon() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

function videoToArticle(video: YouTubeVideoItem): Article {
  return {
    id: `yt_${video.videoId}`,
    articleKey: `youtube:${video.videoId}`,
    feedId: `yt_${video.channelId}`,
    title: video.title,
    link: video.url,
    sourceName: video.channelTitle,
    sourceUrl: video.channelId
      ? `https://www.youtube.com/channel/${encodeURIComponent(video.channelId)}`
      : 'https://www.youtube.com',
    faviconUrl: 'https://www.google.com/s2/favicons?domain=www.youtube.com&sz=64',
    category: 'YouTube',
    author: video.channelTitle,
    publishedAt: video.publishedAt,
    excerpt: video.description,
    paragraphs: video.description ? [video.description] : [],
    imageUrl: video.thumbnailUrl,
    readMinutes: 1,
  };
}

export function YouTubeView({
  youtubeFeeds,
  savedKeySet,
  onToggleSave,
  onAddManualChannel,
  onRemoveFeed,
  minimal = false,
  showAppIcon = true,
}: YouTubeViewProps) {
  const [token, setToken] = useState<string | null>(() => getCachedYouTubeToken());
  const [connectedEmail, setConnectedEmail] = useState<string | null>(() =>
    getCachedYouTubeEmail()
  );
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<YouTubeChannelProfile | null>(null);
  const [subscriptions, setSubscriptions] = useState<YouTubeSubscription[]>([]);
  const [apiVideos, setApiVideos] = useState<YouTubeVideoItem[]>([]);
  const [loadingApi, setLoadingApi] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);

  const [manualVideos, setManualVideos] = useState<YouTubeVideoItem[]>([]);
  const [loadingManual, setLoadingManual] = useState(false);

  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showManageManual, setShowManageManual] = useState(false);

  // Clear in-memory YouTube state whenever the Firebase user signs out
  useEffect(() => {
    return subscribeYouTubeAuthClear(() => {
      setToken(null);
      setConnectedEmail(null);
      setProfile(null);
      setSubscriptions([]);
      setApiVideos([]);
      setNeedsReauth(false);
    });
  }, []);

  const loadAccountData = useCallback(
    async (activeToken: string, channelFilterId = 'all') => {
      setLoadingApi(true);
      setApiError(null);
      setNeedsReauth(false);
      try {
        const [prof, subs] = await Promise.all([
          fetchMyYouTubeProfile(activeToken).catch(() => null),
          fetchMyYouTubeSubscriptions(activeToken),
        ]);
        setProfile(prof);
        setSubscriptions(subs);

        const targetIds =
          channelFilterId !== 'all'
            ? [channelFilterId]
            : subs.map((s) => s.channelId);

        if (targetIds.length > 0) {
          const vids = await fetchLatestVideosForChannels(
            activeToken,
            targetIds,
            channelFilterId !== 'all' ? 1 : 12,
            channelFilterId !== 'all' ? 15 : 4
          );
          setApiVideos(vids);
        } else {
          setApiVideos([]);
        }
      } catch (err) {
        if (isYouTubeUnauthorizedError(err)) {
          setNeedsReauth(true);
          if (!getCachedYouTubeToken()) {
            setToken(null);
          }
        }
        setApiError(
          err instanceof Error && err.message
            ? err.message
            : 'Impossibile caricare i video dal tuo account YouTube.'
        );
      } finally {
        setLoadingApi(false);
      }
    },
    []
  );

  // Fetch live data when connected
  useEffect(() => {
    if (!token) return;
    void loadAccountData(token, selectedChannelId);
  }, [token, selectedChannelId, loadAccountData]);

  // Fetch manually added YouTube RSS feeds (always available even without Google account)
  const loadManualFeeds = useCallback(async () => {
    const enabled = youtubeFeeds.filter((f) => f.enabled);
    if (enabled.length === 0) {
      setManualVideos([]);
      return;
    }
    setLoadingManual(true);
    try {
      const { articles } = await fetchBatchFeeds(enabled, false);
      const mapped: YouTubeVideoItem[] = articles.map((art) => {
        const vidMatch = art.link.match(/[?&]v=([a-zA-Z0-9_-]{6,20})|youtu\.be\/([a-zA-Z0-9_-]{6,20})/);
        const videoId = vidMatch?.[1] || vidMatch?.[2] || art.articleKey;
        const thumb =
          art.imageUrl ||
          (vidMatch?.[1] || vidMatch?.[2]
            ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`
            : '');
        return {
          videoId,
          channelId: art.feedId,
          channelTitle: art.sourceName,
          title: art.title,
          description: art.excerpt,
          thumbnailUrl: thumb,
          publishedAt: art.publishedAt,
          url: art.link,
        };
      });
      setManualVideos(mapped);
    } catch {
      // Leave existing manual videos visible
    } finally {
      setLoadingManual(false);
    }
  }, [youtubeFeeds]);

  useEffect(() => {
    void loadManualFeeds();
  }, [loadManualFeeds]);

  const handleConnect = async () => {
    setConnecting(true);
    setAuthError(null);
    setApiError(null);
    try {
      const { accessToken } = await connectYouTubeAccount();
      setToken(accessToken);
      setConnectedEmail(null);
      setNeedsReauth(false);
    } catch (err) {
      setAuthError(
        err instanceof Error && err.message
          ? err.message
          : 'Accesso annullato o bloccato. Consenti i popup e riprova.'
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    revokeAndClearYouTubeToken();
    setToken(null);
    setConnectedEmail(null);
    setProfile(null);
    setSubscriptions([]);
    setApiVideos([]);
    setApiError(null);
    setNeedsReauth(false);
    setSelectedChannelId('all');
  };

  const handleRefreshAll = () => {
    if (token) {
      void loadAccountData(token, selectedChannelId);
    }
    if (youtubeFeeds.length > 0) {
      void loadManualFeeds();
    }
  };

  const allVideos = useMemo(() => {
    const byUrl = new Map<string, YouTubeVideoItem>();
    for (const v of [...apiVideos, ...manualVideos]) {
      const key = v.url.toLowerCase();
      if (!byUrl.has(key)) byUrl.set(key, v);
    }
    const list = Array.from(byUrl.values());
    list.sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
    return list;
  }, [apiVideos, manualVideos]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allVideos.filter((v) => {
      if (selectedChannelId !== 'all' && v.channelId !== selectedChannelId) {
        return false;
      }
      if (q) {
        const hay = `${v.title} ${v.channelTitle} ${v.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allVideos, selectedChannelId, searchQuery]);

  const isLoading = loadingApi || loadingManual;

  return (
    <section className="max-w-3xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
              {token
                ? `${subscriptions.length} ${subscriptions.length === 1 ? 'iscrizione' : 'iscrizioni'}${
                    youtubeFeeds.length > 0 ? ` · ${youtubeFeeds.length} RSS` : ''
                  }`
                : youtubeFeeds.length > 0
                  ? `${youtubeFeeds.length} ${youtubeFeeds.length === 1 ? 'canale aggiunto' : 'canali aggiunti'}`
                  : 'I tuoi canali e video YouTube'}
            </p>
            <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
              YouTube
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onAddManualChannel}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 transition-colors"
          >
            <Plus className="w-4 h-4 text-pal-royal dark:text-pal-lilac" />
            <span>Aggiungi canale</span>
          </button>

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={isLoading || (!token && youtubeFeeds.length === 0)}
            aria-label="Aggiorna video YouTube"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Connected Account Bar or Connect Prompt */}
      {token ? (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {profile?.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.title}
                className="h-10 w-10 rounded-full object-cover shrink-0 border border-pal-lilac/60"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="h-10 w-10 rounded-full bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
                <Video className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                {profile?.title || 'Account YouTube collegato'}
              </p>
              {connectedEmail && (
                <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate">
                  {connectedEmail}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleDisconnect}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Disconnetti</span>
          </button>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="h-11 w-11 rounded-2xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              <Video className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
                Collega il tuo account YouTube
              </h2>
              <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Accedi con Google per vedere qui tutti i canali a cui sei iscritto e i loro ultimi video, separati dal feed RSS. L’accesso è in sola lettura.
              </p>
            </div>
          </div>

          {authError && (
            <p
              role="alert"
              className="rounded-xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/30 px-3.5 py-2.5 text-xs text-pal-deep dark:text-pal-mist"
            >
              {authError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting}
              className="inline-flex items-center justify-center gap-2.5 min-h-[44px] px-5 rounded-xl bg-white hover:bg-neutral-50 border border-neutral-300 text-neutral-800 text-sm font-medium shadow-xs disabled:opacity-60 transition-colors"
            >
              {connecting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <GoogleIcon />
              )}
              <span>{connecting ? 'Connessione…' : 'Accedi con Google'}</span>
            </button>

            <button
              type="button"
              onClick={onAddManualChannel}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-pal-mist dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Oppure aggiungi un canale RSS</span>
            </button>
          </div>

          {typeof window !== 'undefined' &&
            Boolean((window as unknown as { SfogliaNative?: unknown }).SfogliaNative) && (
              <p className="text-[11px] leading-relaxed text-pal-muted dark:text-pal-lilac/85">
                Nota Android: Google potrebbe bloccare il collegamento OAuth nella WebView integrata dell’APK. Se il popup non si apre, usa i canali RSS YouTube oppure apri FeedMiao in Chrome.
              </p>
            )}
        </div>
      )}

      {/* API Error / Re-auth Banner */}
      {apiError && (
        <div
          role="alert"
          className="rounded-2xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
            {apiError}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {needsReauth ? (
              <button
                type="button"
                onClick={() => void handleConnect()}
                className="px-3.5 py-1.5 rounded-lg bg-pal-royal text-pal-mist text-xs font-semibold"
              >
                Ricollega
              </button>
            ) : (
              token && (
                <button
                  type="button"
                  onClick={() => void loadAccountData(token, selectedChannelId)}
                  className="px-3.5 py-1.5 rounded-lg bg-pal-royal text-pal-mist text-xs font-semibold"
                >
                  Riprova
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Manage manual YouTube RSS channels */}
      {youtubeFeeds.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowManageManual((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-mist/60 dark:hover:bg-white/[0.03] transition-colors"
          >
            <span>Canali YouTube aggiunti manualmente ({youtubeFeeds.length})</span>
            <span className="text-pal-royal dark:text-pal-lilac">
              {showManageManual ? 'Nascondi' : 'Gestisci'}
            </span>
          </button>
          {showManageManual && (
            <div className="divide-y divide-pal-lilac/50 dark:divide-pal-amethyst/20 border-t border-pal-lilac/50 dark:border-pal-amethyst/20">
              {youtubeFeeds.map((feed) => (
                <div
                  key={feed.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-pal-deep dark:text-pal-mist truncate">
                      {feed.name}
                    </p>
                    <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate">
                      {feed.url}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveFeed(feed.id)}
                    aria-label={`Rimuovi ${feed.name}`}
                    className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-royal/15 hover:text-pal-deep transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search & Channel Chips */}
      {(allVideos.length > 0 || subscriptions.length > 0 || youtubeFeeds.length > 0) && (
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-pal-amethyst absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca video o canali…"
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Cancella ricerca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-pal-muted dark:text-pal-lilac"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedChannelId('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                selectedChannelId === 'all'
                  ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                  : 'bg-white dark:bg-pal-dark-card border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:text-pal-deep'
              }`}
            >
              Tutti
            </button>
            {subscriptions.map((sub) => {
              const active = selectedChannelId === sub.channelId;
              return (
                <button
                  key={sub.channelId}
                  type="button"
                  onClick={() => setSelectedChannelId(sub.channelId)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                      : 'bg-white dark:bg-pal-dark-card border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:text-pal-deep'
                  }`}
                >
                  {sub.thumbnailUrl && (
                    <img
                      src={sub.thumbnailUrl}
                      alt=""
                      className="w-4 h-4 rounded-full object-cover shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <span className="max-w-[140px] truncate">{sub.title}</span>
                </button>
              );
            })}
            {youtubeFeeds.map((feed) => {
              const active = selectedChannelId === feed.id;
              return (
                <button
                  key={feed.id}
                  type="button"
                  onClick={() => setSelectedChannelId(feed.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                      : 'bg-white dark:bg-pal-dark-card border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:text-pal-deep'
                  }`}
                >
                  {feed.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Loading Skeletons */}
      {isLoading && allVideos.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/70 dark:border-pal-amethyst/25 overflow-hidden animate-pulse"
            >
              <div className="aspect-video bg-pal-lilac/35 dark:bg-pal-deep" />
              <div className="p-4 space-y-2">
                <div className="h-3 w-28 rounded bg-pal-lilac/50 dark:bg-pal-amethyst/25" />
                <div className="h-4 w-full rounded bg-pal-lilac/50 dark:bg-pal-amethyst/25" />
                <div className="h-4 w-2/3 rounded bg-pal-lilac/35 dark:bg-pal-amethyst/20" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredVideos.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filteredVideos.map((video) => {
            const art = videoToArticle(video);
            const saved = savedKeySet.has(art.articleKey);
            const safeUrl = isSafeHttpUrl(video.url) ? video.url : '';
            return (
              <article
                key={video.url}
                className={`group overflow-hidden rounded-2xl transition-all hover:-translate-y-0.5 ${
                  minimal
                    ? 'bg-white dark:bg-pal-dark-card ring-1 ring-pal-lilac/65 dark:ring-white/[0.07]'
                    : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28'
                }`}
              >
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block relative aspect-video bg-pal-deep overflow-hidden"
                >
                  {video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-pal-mist/60">
                      <Video className="w-10 h-10" />
                    </div>
                  )}
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/30 transition-colors"
                  >
                    <span className="h-11 w-11 rounded-full bg-black/70 text-white flex items-center justify-center shadow-lg">
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </span>
                  </span>
                </a>

                <div className="p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-pal-muted dark:text-pal-lilac">
                    <span className="font-semibold text-pal-deep dark:text-pal-mist truncate">
                      {video.channelTitle}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {formatRelativeTimeIt(video.publishedAt)}
                    </span>
                  </div>

                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block font-editorial text-sm font-semibold leading-snug text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-lilac line-clamp-2"
                  >
                    {video.title}
                  </a>

                  <div className="flex items-center justify-end gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onToggleSave(art)}
                      aria-pressed={saved}
                      aria-label={saved ? 'Rimuovi dai salvati' : 'Salva video'}
                      title={saved ? 'Rimuovi dai salvati' : 'Salva nei preferiti'}
                      className={`inline-flex items-center justify-center h-8 w-8 rounded-lg transition-colors ${
                        saved
                          ? 'text-pal-royal dark:text-pal-amethyst bg-pal-lilac/35 dark:bg-pal-amethyst/20'
                          : 'text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30'
                      }`}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${saved ? 'fill-current' : ''}`} />
                    </button>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Apri su YouTube"
                        title="Apri su YouTube"
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (token || youtubeFeeds.length > 0) && !isLoading ? (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-8 text-center space-y-2">
          <p className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
            {searchQuery.trim()
              ? 'Nessun video trovato'
              : 'Nessun video disponibile'}
          </p>
          <p className="text-xs text-pal-muted dark:text-pal-lilac">
            {searchQuery.trim()
              ? 'Prova a rimuovere la ricerca per vedere tutti i video.'
              : 'Iscriviti ad alcuni canali su YouTube oppure aggiungi un canale manualmente qui sopra.'}
          </p>
        </div>
      ) : null}
    </section>
  );
}
