import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Compass,
  ExternalLink,
  Mic,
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
  loadCachedYouTubeVideos,
  saveCachedYouTubeVideos,
  SUGGESTED_YOUTUBE_CHANNELS,
  SUGGESTED_YOUTUBE_GROUPS,
  type SuggestedYouTubeChannel,
  type SuggestedYouTubeGroup,
  type YouTubeVideoItem,
} from '../lib/youtube';
import { formatFriendlyError } from '../lib/statusFormatting';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
  type FeedSource,
} from '../types/feed';
import {
  SectionEmptyState,
  SectionErrorBanner,
  SectionLoadingState,
} from './SectionState';

interface YouTubeViewProps {
  youtubeFeeds: FeedSource[];
  savedKeySet: Set<string>;
  onToggleSave: (article: Article) => void;
  onAddManualChannel: () => void;
  onAddSuggestedChannel: (channel: SuggestedYouTubeChannel) => void;
  onRemoveFeed: (feedId: string) => void;
  onVideosLoaded?: (videos: YouTubeVideoItem[]) => void;
  minimal?: boolean;
  showAppIcon?: boolean;
}

function videoToArticle(video: YouTubeVideoItem): Article {
  const safeUrl = isSafeHttpUrl(video.url) ? video.url : '';
  return {
    id: `yt_${video.videoId}`,
    articleKey: `yt:${video.videoId}`,
    feedId: video.channelId || 'youtube',
    title: video.title,
    link: safeUrl,
    sourceName: video.channelTitle || 'YouTube',
    sourceUrl: safeUrl,
    faviconUrl: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=64',
    category: 'YouTube',
    author: video.channelTitle || '',
    publishedAt: video.publishedAt || new Date().toISOString(),
    excerpt: video.description || '',
    paragraphs: video.description ? [video.description] : [],
    imageUrl: isSafeHttpUrl(video.thumbnailUrl) ? video.thumbnailUrl : '',
    readMinutes: 5,
  };
}

export function YouTubeView({
  youtubeFeeds,
  savedKeySet,
  onToggleSave,
  onAddManualChannel,
  onAddSuggestedChannel,
  onRemoveFeed,
  onVideosLoaded,
  minimal = false,
  showAppIcon = true,
}: YouTubeViewProps) {
  const [videos, setVideos] = useState<YouTubeVideoItem[]>(() =>
    youtubeFeeds.length > 0 ? loadCachedYouTubeVideos() : []
  );
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showManageChannels, setShowManageChannels] = useState(false);
  const [showDiscover, setShowDiscover] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<'Tutti' | SuggestedYouTubeGroup>('Tutti');

  const followedFeedUrlSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of youtubeFeeds) {
      set.add(f.url.toLowerCase());
      if (f.siteUrl) set.add(f.siteUrl.toLowerCase());
    }
    return set;
  }, [youtubeFeeds]);

  const isChannelFollowed = useCallback(
    (ch: SuggestedYouTubeChannel) =>
      followedFeedUrlSet.has(ch.feedUrl.toLowerCase()) ||
      followedFeedUrlSet.has(ch.siteUrl.toLowerCase()) ||
      youtubeFeeds.some((f) => f.id === `yt_${ch.channelId}`),
    [followedFeedUrlSet, youtubeFeeds]
  );

  const loadChannels = useCallback(
    async (forceRefresh = false) => {
      const enabled = youtubeFeeds.filter((f) => f.enabled);
      if (enabled.length === 0) {
        setVideos([]);
        saveCachedYouTubeVideos([]);
        onVideosLoaded?.([]);
        setLoadError(null);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const { articles, feedStatuses, fetchedAt } = await fetchBatchFeeds(enabled, forceRefresh);
        const mapped: YouTubeVideoItem[] = articles.map((art) => {
          const vidMatch = art.link.match(
            /[?&]v=([a-zA-Z0-9_-]{6,20})|youtu\.be\/([a-zA-Z0-9_-]{6,20})/
          );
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
        mapped.sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
        setVideos(mapped);
        saveCachedYouTubeVideos(mapped);
        onVideosLoaded?.(mapped);
        const okCount = Array.isArray(feedStatuses)
          ? feedStatuses.filter((s) => s.ok).length
          : 0;
        const failedStatuses = Array.isArray(feedStatuses)
          ? feedStatuses.filter((s) => !s.ok)
          : [];
        if (okCount > 0 || !Array.isArray(feedStatuses) || feedStatuses.length === 0) {
          setLastUpdated(fetchedAt || new Date().toISOString());
        }
        if (failedStatuses.length > 0) {
          if (failedStatuses.length === 1) {
            setLoadError(
              formatFriendlyError(
                failedStatuses[0].error,
                'Un canale YouTube non ha risposto nell’ultimo aggiornamento.'
              )
            );
          } else {
            setLoadError(
              `${failedStatuses.length} canali YouTube non hanno risposto nell’ultimo aggiornamento.`
            );
          }
        }
      } catch (err) {
        setLoadError(
          formatFriendlyError(
            err instanceof Error ? err.message : null,
            'Impossibile aggiornare i canali YouTube in questo momento.'
          )
        );
      } finally {
        setLoading(false);
      }
    },
    [youtubeFeeds, onVideosLoaded]
  );

  useEffect(() => {
    void loadChannels(false);
  }, [loadChannels]);

  useEffect(() => {
    if (
      selectedChannelId !== 'all' &&
      !youtubeFeeds.some((f) => f.id === selectedChannelId)
    ) {
      setSelectedChannelId('all');
    }
  }, [youtubeFeeds, selectedChannelId]);

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((v) => {
      if (selectedChannelId !== 'all' && v.channelId !== selectedChannelId) {
        return false;
      }
      if (q) {
        const hay = `${v.title} ${v.channelTitle} ${v.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [videos, selectedChannelId, searchQuery]);

  const visibleSuggestions = useMemo(() => {
    if (selectedGroup === 'Tutti') return SUGGESTED_YOUTUBE_CHANNELS;
    return SUGGESTED_YOUTUBE_CHANNELS.filter((c) => c.group === selectedGroup);
  }, [selectedGroup]);

  const discoverPanel = (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac flex items-center justify-center shrink-0">
              <Mic className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
                Podcast e canali più seguiti in Italia
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                Tocca «Segui» per aggiungere gli ultimi episodi e video solo in questa sezione, senza account Google e separati dal feed RSS.
              </p>
            </div>
          </div>
          {youtubeFeeds.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDiscover(false)}
              aria-label="Chiudi suggeriti"
              className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(['Tutti', ...SUGGESTED_YOUTUBE_GROUPS] as const).map((grp) => {
            const active = selectedGroup === grp;
            return (
              <button
                key={grp}
                type="button"
                onClick={() => setSelectedGroup(grp)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                    : 'bg-pal-mist/65 dark:bg-pal-dark-bg border-pal-lilac/70 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                }`}
              >
                {grp}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibleSuggestions.map((ch) => {
            const followed = isChannelFollowed(ch);
            return (
              <div
                key={ch.channelId}
                className={`rounded-xl p-3.5 flex items-center justify-between gap-3 transition-colors ${
                  minimal
                    ? 'bg-pal-mist/55 dark:bg-pal-dark-bg/70 ring-1 ring-pal-lilac/55 dark:ring-white/[0.06]'
                    : 'bg-pal-mist/55 dark:bg-pal-dark-bg/70 border border-pal-lilac/65 dark:border-pal-amethyst/22'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist truncate">
                      {ch.name}
                    </p>
                  </div>
                  <p className="text-[11px] leading-snug text-pal-muted dark:text-pal-lilac line-clamp-2">
                    {ch.description}
                  </p>
                  <p className="text-[10.5px] font-medium text-pal-subtle dark:text-pal-lilac/70">
                    {ch.group} · {ch.handle}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={followed}
                  onClick={() => onAddSuggestedChannel(ch)}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    followed
                      ? 'bg-pal-lilac/40 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-lilac cursor-default'
                      : 'bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg'
                  }`}
                >
                  {followed ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Seguito</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Segui</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-pal-lilac/50 dark:border-pal-amethyst/20">
          <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
            Cerchi un altro canale? Incolla link o <span className="font-mono">@handle</span>.
          </p>
          <button
            type="button"
            onClick={onAddManualChannel}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-pal-royal dark:text-pal-lilac" />
            <span>Aggiungi un altro canale</span>
          </button>
        </div>
      </div>
    </div>
  );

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
              {youtubeFeeds.length > 0
                ? `${youtubeFeeds.length} ${youtubeFeeds.length === 1 ? 'canale seguito' : 'canali seguiti'}`
                : 'Podcast e canali YouTube italiani'}
              {lastUpdated && youtubeFeeds.length > 0 && (
                <>
                  <span aria-hidden="true" className="mx-2">
                    ·
                  </span>
                  <span>Aggiornato {formatRelativeTimeIt(lastUpdated)}</span>
                </>
              )}
            </p>
            <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
              YouTube
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {youtubeFeeds.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDiscover((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border text-xs font-semibold transition-colors ${
                showDiscover
                  ? 'bg-pal-lilac/45 dark:bg-pal-amethyst/25 border-pal-royal/40 text-pal-royal dark:text-pal-mist'
                  : 'bg-white dark:bg-pal-dark-card border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25'
              }`}
            >
              <Compass className="w-4 h-4 text-pal-royal dark:text-pal-lilac" />
              <span>Scopri</span>
            </button>
          )}

          <button
            type="button"
            onClick={onAddManualChannel}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Aggiungi canale</span>
          </button>

          <button
            type="button"
            onClick={() => void loadChannels(true)}
            disabled={loading || youtubeFeeds.length === 0}
            aria-label="Aggiorna video YouTube"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Discovery Screen: always shown when empty, toggleable otherwise */}
      {(youtubeFeeds.length === 0 || showDiscover) && discoverPanel}

      {/* Error Banner */}
      {loadError && (
        <SectionErrorBanner
          message={loadError}
          onRetry={() => void loadChannels(true)}
          retryLoading={loading}
        />
      )}

      {/* Manage YouTube RSS channels */}
      {youtubeFeeds.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowManageChannels((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-mist/60 dark:hover:bg-white/[0.03] transition-colors"
          >
            <span>Canali YouTube seguiti ({youtubeFeeds.length})</span>
            <span className="text-pal-royal dark:text-pal-lilac">
              {showManageChannels ? 'Nascondi' : 'Gestisci'}
            </span>
          </button>
          {showManageChannels && (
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
      {youtubeFeeds.length > 0 && (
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
      {loading && videos.length === 0 ? (
        <SectionLoadingState
          variant="cards"
          count={4}
          label="Caricamento video YouTube…"
        />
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
      ) : youtubeFeeds.length > 0 && !loading ? (
        <SectionEmptyState
          title={
            searchQuery.trim()
              ? 'Nessun video trovato'
              : 'Nessun video disponibile'
          }
          description={
            searchQuery.trim()
              ? 'Prova a rimuovere la ricerca per vedere tutti i video.'
              : 'Premi «Aggiorna ora» oppure verifica che il canale YouTube abbia video pubblici.'
          }
          actionLabel={searchQuery.trim() ? 'Mostra tutti' : 'Aggiorna ora'}
          onAction={
            searchQuery.trim()
              ? () => setSearchQuery('')
              : () => void loadChannels(true)
          }
          actionLoading={!searchQuery.trim() && loading}
        />
      ) : null}
    </section>
  );
}
