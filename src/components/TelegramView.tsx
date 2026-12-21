import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronRight,
  ExternalLink,
  List,
  RefreshCw,
  Search,
  Settings2,
  Tag,
} from 'lucide-react';
import {
  matchArticleAgainstTags,
  type NotificationSettings,
} from '../lib/notifications';
import {
  type TelegramChannel,
  type TelegramChannelStatus,
} from '../lib/telegram';
import {
  formatRelativeTimeIt,
  getSwatchByIndex,
  isSafeHttpUrl,
  type Article,
} from '../types/feed';
import { SourceFavicon } from './ArticleImage';
import { TelegramManagePanel } from './TelegramManagePanel';

interface TelegramViewProps {
  channels: TelegramChannel[];
  statuses: Record<string, TelegramChannelStatus>;
  postsByChannel: Record<string, Article[]>;
  loading: boolean;
  globalTags: string[];
  notificationSettings: NotificationSettings;
  onUpdateNotificationSettings: (next: NotificationSettings) => void;
  savedKeySet: ReadonlySet<string>;
  onToggleSave: (article: Article) => void;
  onRefreshAll: () => void;
  onAddChannel: (channel: TelegramChannel, initialPosts: Article[]) => void;
  onUpdateChannel: (channelId: string, patch: Partial<TelegramChannel>) => void;
  onRemoveChannel: (channelId: string) => void;
  onOpenPost: (article: Article) => void;
  minimal?: boolean;
}

function sortPostsNewestFirst(list: Article[] | undefined): Article[] {
  if (!Array.isArray(list) || list.length === 0) return [];
  return [...list].sort((a, b) => {
    const tA = a.publishedAt ? Date.parse(a.publishedAt) || 0 : 0;
    const tB = b.publishedAt ? Date.parse(b.publishedAt) || 0 : 0;
    if (tB !== tA) return tB - tA;
    return b.articleKey.localeCompare(a.articleKey);
  });
}

function TelegramPostCard({
  post,
  idx,
  matchedTags,
  showSource,
  isSaved,
  onToggleSave,
  onOpenPost,
  minimal = false,
}: {
  post: Article;
  idx: number;
  matchedTags: string[];
  showSource: boolean;
  isSaved: boolean;
  onToggleSave: (article: Article) => void;
  onOpenPost: (article: Article) => void;
  minimal?: boolean;
}) {
  const relTime = formatRelativeTimeIt(post.publishedAt);
  const swatch = getSwatchByIndex(idx);
  const safeHref = isSafeHttpUrl(post.link) ? post.link : '';

  return (
    <article
      onClick={() => onOpenPost(post)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenPost(post);
        }
      }}
      className={`group cursor-pointer overflow-hidden rounded-2xl flex flex-col transition-all duration-200 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
        minimal
          ? 'bg-white dark:bg-pal-dark-card ring-1 ring-black/[0.06] dark:ring-white/[0.08] hover:ring-black/[0.14] dark:hover:ring-white/[0.16]'
          : `border hover:-translate-y-0.5 ${swatch.cardClass}`
      }`}
    >
      {post.imageUrl && isSafeHttpUrl(post.imageUrl) && (
        <div className="aspect-[16/9] w-full overflow-hidden bg-pal-mist dark:bg-pal-deep shrink-0">
          <img
            src={post.imageUrl}
            alt={post.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </div>
      )}

      <div className="p-4 sm:p-5 flex-1 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-pal-muted dark:text-pal-lilac min-w-0">
            {showSource && (
              <>
                <SourceFavicon src={post.faviconUrl} name={post.sourceName} />
                <span className="font-semibold text-pal-deep dark:text-pal-mist truncate">
                  {post.sourceName}
                </span>
                {relTime && <span aria-hidden="true">·</span>}
              </>
            )}
            {relTime && (
              <span className="shrink-0 font-mono tabular-nums text-[11px]">
                {relTime}
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(post);
              }}
              aria-pressed={isSaved}
              aria-label={isSaved ? 'Rimuovi dai salvati' : 'Salva post'}
              title={isSaved ? 'Rimuovi dai salvati' : 'Salva post'}
              className={`inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-xl transition-colors ${
                isSaved
                  ? 'text-pal-deep dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-amethyst/25'
                  : 'text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
            </button>
            {safeHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                aria-label="Apri su Telegram"
                title="Apri su Telegram"
                className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-xl text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </div>

        <h2 className="font-editorial text-[17px] font-semibold leading-snug text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-lilac transition-colors line-clamp-3">
          {post.title}
        </h2>

        {post.excerpt && post.excerpt !== post.title && (
          <p className="text-xs leading-relaxed text-pal-body dark:text-pal-dark-body line-clamp-3">
            {post.excerpt}
          </p>
        )}

        {matchedTags.length > 0 && (
          <div className={`mt-auto pt-1 flex flex-wrap ${minimal ? 'gap-x-2.5 gap-y-1' : 'gap-1.5'}`}>
            {matchedTags.map((tag) =>
              minimal ? (
                <span
                  key={tag}
                  className="text-[11px] font-medium text-pal-royal dark:text-pal-lilac"
                >
                  #{tag}
                </span>
              ) : (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-pal-royal/12 dark:bg-pal-amethyst/25 text-[11px] font-semibold text-pal-royal dark:text-pal-mist"
                >
                  <Tag className="w-2.5 h-2.5" />
                  <span>{tag}</span>
                </span>
              )
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export function TelegramView({
  channels,
  statuses,
  postsByChannel,
  loading,
  globalTags,
  notificationSettings,
  onUpdateNotificationSettings,
  savedKeySet,
  onToggleSave,
  onRefreshAll,
  onAddChannel,
  onUpdateChannel,
  onRemoveChannel,
  onOpenPost,
  minimal = false,
}: TelegramViewProps) {
  const [section, setSection] = useState<'channels' | 'tags'>('channels');
  const [mode, setMode] = useState<'browse' | 'manage'>('browse');
  const [openedChannelId, setOpenedChannelId] = useState<string | null>(null);
  const [channelSearch, setChannelSearch] = useState('');
  const [postSearch, setPostSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('Tutti');
  const [tagSearch, setTagSearch] = useState('');

  const activeChannels = useMemo(
    () => channels.filter((ch) => ch.enabled),
    [channels]
  );

  const openedChannel = useMemo(
    () =>
      openedChannelId
        ? channels.find((ch) => ch.id === openedChannelId) ?? null
        : null,
    [channels, openedChannelId]
  );

  const filteredChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    if (!q) return channels;
    return channels.filter((ch) => {
      const hay = `${ch.name} ${ch.username} ${ch.description} ${ch.tags.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [channels, channelSearch]);

  const openedChannelPosts = useMemo(() => {
    if (!openedChannel) return [];
    const sorted = sortPostsNewestFirst(postsByChannel[openedChannel.id]);
    const q = postSearch.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((post) => {
      const hay = `${post.title} ${post.excerpt} ${post.author}`.toLowerCase();
      return hay.includes(q);
    });
  }, [openedChannel, postsByChannel, postSearch]);

  const allConfiguredTags = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ch of channels) {
      for (const t of ch.tags) {
        const lower = t.toLowerCase();
        if (!seen.has(lower)) {
          seen.add(lower);
          list.push(t);
        }
      }
    }
    for (const t of globalTags) {
      const lower = t.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        list.push(t);
      }
    }
    return list;
  }, [channels, globalTags]);

  const tagMatchedEntries = useMemo(() => {
    const entries: Array<{ post: Article; matchedTags: string[] }> = [];
    for (const ch of activeChannels) {
      const combinedTags = Array.from(new Set([...ch.tags, ...globalTags]));
      if (combinedTags.length === 0) continue;
      const list = postsByChannel[ch.id];
      if (!Array.isArray(list)) continue;
      for (const post of list) {
        const matchedTags = matchArticleAgainstTags(post, combinedTags);
        if (matchedTags.length > 0) {
          entries.push({ post, matchedTags });
        }
      }
    }
    entries.sort((a, b) => {
      const tA = a.post.publishedAt ? Date.parse(a.post.publishedAt) || 0 : 0;
      const tB = b.post.publishedAt ? Date.parse(b.post.publishedAt) || 0 : 0;
      if (tB !== tA) return tB - tA;
      return b.post.articleKey.localeCompare(a.post.articleKey);
    });
    return entries;
  }, [activeChannels, globalTags, postsByChannel]);

  const tagMatchCounts = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const entry of tagMatchedEntries) {
      const seenInPost = new Set<string>();
      for (const tag of entry.matchedTags) {
        const key = tag.toLowerCase();
        if (seenInPost.has(key)) continue;
        seenInPost.add(key);
        const existing = counts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(key, { label: tag, count: 1 });
        }
      }
    }
    return Array.from(counts.values()).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'it')
    );
  }, [tagMatchedEntries]);

  const effectiveSelectedTag =
    selectedTag === 'Tutti' ||
    tagMatchCounts.some((t) => t.label.toLowerCase() === selectedTag.toLowerCase())
      ? selectedTag
      : 'Tutti';

  const filteredTagEntries = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    const selLower = effectiveSelectedTag.toLowerCase();
    return tagMatchedEntries.filter(({ post, matchedTags }) => {
      if (
        effectiveSelectedTag !== 'Tutti' &&
        !matchedTags.some((t) => t.toLowerCase() === selLower)
      ) {
        return false;
      }
      if (q) {
        const hay = `${post.title} ${post.excerpt} ${post.sourceName} ${matchedTags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tagMatchedEntries, effectiveSelectedTag, tagSearch]);

  const handleOpenChannel = (channelId: string) => {
    setOpenedChannelId(channelId);
    setPostSearch('');
    setMode('browse');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleBackToList = () => {
    setOpenedChannelId(null);
    setPostSearch('');
    setMode('browse');
  };

  // First-time empty state or explicit management mode
  if (channels.length === 0 || mode === 'manage') {
    return (
      <section className="space-y-5 max-w-3xl mx-auto md:max-w-none">
        <div className="space-y-3">
          {channels.length > 0 && (
            <button
              type="button"
              onClick={() => setMode('browse')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Torna a Telegram</span>
            </button>
          )}

          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
              {channels.length === 0 ? 'Telegram' : 'Gestisci canali'}
            </h1>
            <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
              {channels.length === 0
                ? 'Collega un canale pubblico Telegram per vedere qui la lista e ricevere avvisi sui tag.'
                : 'Aggiungi o rimuovi canali pubblici, tag di avviso e notifiche push.'}
            </p>
          </div>
        </div>

        <TelegramManagePanel
          channels={channels}
          statuses={statuses}
          notificationSettings={notificationSettings}
          onUpdateNotificationSettings={onUpdateNotificationSettings}
          onAddChannel={onAddChannel}
          onUpdateChannel={onUpdateChannel}
          onRemoveChannel={onRemoveChannel}
          onOpenPostsAfterAdd={() => {
            setMode('browse');
            setSection('channels');
            setOpenedChannelId(null);
          }}
        />
      </section>
    );
  }

  // Channel detail view: all posts from the selected channel
  if (openedChannel) {
    const st = statuses[openedChannel.id];
    const allChannelPosts = sortPostsNewestFirst(postsByChannel[openedChannel.id]);
    const combinedTags = Array.from(
      new Set([...openedChannel.tags, ...globalTags])
    );
    const safeChannelUrl = isSafeHttpUrl(openedChannel.channelUrl)
      ? openedChannel.channelUrl
      : `https://t.me/${openedChannel.username}`;

    return (
      <section className="space-y-5 max-w-3xl mx-auto md:max-w-none">
        <div className="space-y-4">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Tutti i canali</span>
          </button>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <SourceFavicon
                src={openedChannel.avatarUrl}
                name={openedChannel.name}
                size="md"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist truncate">
                    {openedChannel.name}
                  </h1>
                  <a
                    href={safeChannelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Apri ${openedChannel.name} su Telegram`}
                    title="Apri su Telegram"
                    className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 shrink-0 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
                <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
                  @{openedChannel.username}
                  <span aria-hidden="true" className="mx-1.5">
                    ·
                  </span>
                  <span className="font-mono tabular-nums">
                    {allChannelPosts.length}{' '}
                    {allChannelPosts.length === 1 ? 'articolo' : 'articoli'}
                  </span>
                  {!openedChannel.enabled && (
                    <>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span>In pausa</span>
                    </>
                  )}
                </p>
                {openedChannel.description && (
                  <p className="mt-1.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac line-clamp-2 max-w-2xl">
                    {openedChannel.description}
                  </p>
                )}
                {openedChannel.tags.length > 0 && (
                  <div className={`mt-2 flex flex-wrap ${minimal ? 'gap-x-2.5 gap-y-1' : 'gap-1.5'}`}>
                    {openedChannel.tags.map((tag) =>
                      minimal ? (
                        <span
                          key={tag}
                          className="text-[11px] font-medium text-pal-royal dark:text-pal-lilac"
                        >
                          #{tag}
                        </span>
                      ) : (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-pal-royal/10 dark:bg-pal-amethyst/22 text-[11px] font-semibold text-pal-royal dark:text-pal-mist"
                        >
                          <Tag className="w-2.5 h-2.5" />
                          <span>{tag}</span>
                        </span>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {allChannelPosts.length > 0 && (
                <div className="relative flex-1 sm:w-48 md:w-56">
                  <Search
                    className="w-4 h-4 text-pal-amethyst absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={postSearch}
                    onChange={(e) => setPostSearch(e.target.value)}
                    placeholder="Cerca nel canale…"
                    aria-label={`Cerca negli articoli di ${openedChannel.name}`}
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={onRefreshAll}
                disabled={loading || !openedChannel.enabled}
                aria-label="Aggiorna canale Telegram"
                title="Aggiorna"
                className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {st && !st.ok && openedChannel.enabled && (
          <div
            role="alert"
            className="rounded-2xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 p-4 flex items-center justify-between gap-4"
          >
            <p className="text-xs sm:text-sm text-pal-deep dark:text-pal-mist">
              {st.error || 'Canale temporaneamente non raggiungibile.'}
            </p>
            <button
              type="button"
              onClick={onRefreshAll}
              disabled={loading}
              className="px-3.5 py-1.5 rounded-lg bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Riprova
            </button>
          </div>
        )}

        {loading && allChannelPosts.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className="rounded-2xl border border-pal-lilac/65 dark:border-pal-amethyst/20 bg-white dark:bg-pal-dark-card p-5 animate-pulse space-y-3"
              >
                <div className="h-32 w-full rounded-xl bg-pal-lilac/40 dark:bg-pal-amethyst/20" />
                <div className="h-3 w-28 rounded bg-pal-lilac/50 dark:bg-pal-amethyst/25" />
                <div className="h-4 w-11/12 rounded bg-pal-lilac/50 dark:bg-pal-amethyst/25" />
                <div className="h-4 w-3/4 rounded bg-pal-lilac/35 dark:bg-pal-amethyst/18" />
              </div>
            ))}
          </div>
        ) : openedChannelPosts.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 p-10 text-center space-y-2">
            <h2 className="font-editorial text-xl font-semibold text-pal-deep dark:text-pal-mist">
              {postSearch.trim()
                ? 'Nessun articolo trovato'
                : 'Nessun articolo disponibile'}
            </h2>
            <p className="text-sm text-pal-muted dark:text-pal-lilac">
              {postSearch.trim()
                ? 'Prova a modificare o rimuovere la ricerca.'
                : !openedChannel.enabled
                  ? 'Questo canale è in pausa. Riattivalo dalle Impostazioni per scaricare nuovi post.'
                  : 'Tocca Aggiorna per scaricare gli ultimi post pubblicati dal canale.'}
            </p>
            {postSearch.trim() && (
              <button
                type="button"
                onClick={() => setPostSearch('')}
                className="mt-2 px-4 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors"
              >
                Mostra tutti i post
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
            {openedChannelPosts.map((post, idx) => {
              const matched =
                combinedTags.length > 0
                  ? matchArticleAgainstTags(post, combinedTags)
                  : [];
              return (
                <TelegramPostCard
                  key={post.articleKey}
                  post={post}
                  idx={idx}
                  matchedTags={matched}
                  showSource={false}
                  isSaved={savedKeySet.has(post.articleKey)}
                  onToggleSave={onToggleSave}
                  onOpenPost={onOpenPost}
                  minimal={minimal}
                />
              );
            })}
          </div>
        )}
      </section>
    );
  }

  // Main Telegram view: switcher between Canali list & Risultati tag
  return (
    <section className="space-y-5 max-w-3xl mx-auto md:max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-pal-muted dark:text-pal-lilac truncate">
            <span className="font-mono tabular-nums">
              {activeChannels.length}{' '}
              {activeChannels.length === 1 ? 'canale attivo' : 'canali attivi'}
            </span>
            {channels.length > activeChannels.length && (
              <>
                <span aria-hidden="true" className="mx-1.5">
                  su
                </span>
                <span className="font-mono tabular-nums">{channels.length}</span>
              </>
            )}
            {allConfiguredTags.length > 0 && (
              <>
                <span aria-hidden="true" className="mx-2">
                  ·
                </span>
                <span className="font-mono tabular-nums">
                  {allConfiguredTags.length} tag
                </span>
              </>
            )}
          </p>
          <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-pal-deep dark:text-pal-mist">
            Telegram
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {section === 'channels' && channels.length > 3 && (
            <div className="relative flex-1 sm:w-48 md:w-56">
              <Search
                className="w-4 h-4 text-pal-amethyst absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={channelSearch}
                onChange={(e) => setChannelSearch(e.target.value)}
                placeholder="Cerca canale…"
                aria-label="Cerca tra i canali Telegram"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
              />
            </div>
          )}

          {section === 'tags' && tagMatchedEntries.length > 0 && (
            <div className="relative flex-1 sm:w-48 md:w-56">
              <Search
                className="w-4 h-4 text-pal-amethyst absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={tagSearch}
                onChange={(e) => setTagSearch(e.target.value)}
                placeholder="Cerca nei risultati…"
                aria-label="Cerca nei risultati dei tag"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
              />
            </div>
          )}

          <button
            type="button"
            onClick={onRefreshAll}
            disabled={loading || activeChannels.length === 0}
            aria-label="Aggiorna canali Telegram"
            title="Aggiorna canali Telegram"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setMode('manage')}
            aria-label="Gestisci canali Telegram"
            title="Gestisci canali, tag e notifiche"
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 transition-colors whitespace-nowrap"
          >
            <Settings2 className="w-4 h-4" />
            <span>Gestisci</span>
          </button>
        </div>
      </div>

      {/* Section Tabs: Canali vs Risultati tag */}
      <div
        role="tablist"
        aria-label="Sezioni Telegram"
        className={`flex items-center overflow-x-auto no-scrollbar ${
          minimal
            ? 'gap-6 border-b border-black/[0.08] dark:border-white/[0.09]'
            : 'gap-2 pb-0.5'
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={section === 'channels'}
          onClick={() => setSection('channels')}
          className={
            minimal
              ? `inline-flex items-center gap-1.5 pb-2.5 -mb-px border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  section === 'channels'
                    ? 'border-pal-royal text-pal-deep dark:border-pal-amethyst dark:text-pal-mist'
                    : 'border-transparent text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                }`
              : `inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  section === 'channels'
                    ? 'bg-pal-royal text-pal-mist border border-pal-royal dark:bg-pal-amethyst dark:text-pal-dark-bg dark:border-pal-amethyst'
                    : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                }`
          }
        >
          <List className="w-3.5 h-3.5" />
          <span>Canali</span>
          <span className="font-mono tabular-nums opacity-75">
            {channels.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={section === 'tags'}
          onClick={() => setSection('tags')}
          className={
            minimal
              ? `inline-flex items-center gap-1.5 pb-2.5 -mb-px border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  section === 'tags'
                    ? 'border-pal-royal text-pal-deep dark:border-pal-amethyst dark:text-pal-mist'
                    : 'border-transparent text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                }`
              : `inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  section === 'tags'
                    ? 'bg-pal-royal text-pal-mist border border-pal-royal dark:bg-pal-amethyst dark:text-pal-dark-bg dark:border-pal-amethyst'
                    : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40'
                }`
          }
        >
          <Tag className="w-3.5 h-3.5" />
          <span>Risultati tag</span>
          {tagMatchedEntries.length > 0 && (
            <span className="font-mono tabular-nums opacity-75">
              {tagMatchedEntries.length}
            </span>
          )}
        </button>
      </div>

      {section === 'channels' ? (
        filteredChannels.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 p-10 text-center space-y-2">
            <h2 className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist">
              Nessun canale trovato
            </h2>
            <p className="text-xs text-pal-muted dark:text-pal-lilac">
              Prova a rimuovere la ricerca per rivedere tutti i canali.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredChannels.map((ch) => {
              const channelPosts = sortPostsNewestFirst(postsByChannel[ch.id]);
              const latestPost = channelPosts[0];
              const latestTime = latestPost?.publishedAt
                ? formatRelativeTimeIt(latestPost.publishedAt)
                : '';
              const st = statuses[ch.id];

              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleOpenChannel(ch.id)}
                  className={`group w-full rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
                    minimal
                      ? 'bg-white dark:bg-pal-dark-card ring-1 ring-black/[0.06] dark:ring-white/[0.08] hover:ring-black/[0.15] dark:hover:ring-white/[0.18]'
                      : 'bg-white hover:bg-pal-lilac/18 dark:bg-pal-dark-card dark:hover:bg-pal-deep border border-pal-lilac/85 dark:border-pal-amethyst/30'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <SourceFavicon
                      src={ch.avatarUrl}
                      name={ch.name}
                      size="md"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="font-editorial text-base sm:text-lg font-semibold text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-lilac transition-colors truncate">
                          {ch.name}
                        </h2>
                        {latestTime && (
                          <span className="shrink-0 font-mono tabular-nums text-[11px] text-pal-muted dark:text-pal-lilac">
                            {latestTime}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-pal-muted dark:text-pal-lilac truncate">
                        @{ch.username}
                        <span aria-hidden="true" className="mx-1.5">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {channelPosts.length}{' '}
                          {channelPosts.length === 1 ? 'articolo' : 'articoli'}
                        </span>
                        {!ch.enabled ? (
                          <span className="ml-1.5">· In pausa</span>
                        ) : st && !st.ok ? (
                          <span className="ml-1.5 font-medium text-pal-royal dark:text-pal-lilac">
                            · Non raggiungibile
                          </span>
                        ) : null}
                      </p>

                      {latestPost && (
                        <p className="text-xs text-pal-body dark:text-pal-dark-body line-clamp-1">
                          {latestPost.title}
                        </p>
                      )}

                      {ch.tags.length > 0 && (
                        <div className={`pt-0.5 flex flex-wrap ${minimal ? 'gap-x-2 gap-y-0.5' : 'gap-1'}`}>
                          {ch.tags.slice(0, 4).map((tag) =>
                            minimal ? (
                              <span
                                key={tag}
                                className="text-[11px] font-medium text-pal-royal dark:text-pal-lilac"
                              >
                                #{tag}
                              </span>
                            ) : (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-pal-royal/10 dark:bg-pal-amethyst/22 text-[10px] font-semibold text-pal-royal dark:text-pal-mist"
                              >
                                <Tag className="w-2.5 h-2.5" />
                                <span>{tag}</span>
                              </span>
                            )
                          )}
                          {ch.tags.length > 4 && (
                            <span className="text-[10px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac px-0.5 py-0.5">
                              +{ch.tags.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <ChevronRight className="w-5 h-5 text-pal-amethyst dark:text-pal-lilac group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {allConfiguredTags.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 p-10 text-center space-y-3">
              <h2 className="font-editorial text-xl font-semibold text-pal-deep dark:text-pal-mist">
                Nessun tag configurato
              </h2>
              <p className="text-sm text-pal-muted dark:text-pal-lilac max-w-md mx-auto">
                Aggiungi parole chiave ai tuoi canali Telegram per raccogliere qui automaticamente tutti i post corrispondenti.
              </p>
              <button
                type="button"
                onClick={() => setMode('manage')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors"
              >
                <Settings2 className="w-4 h-4" />
                <span>Aggiungi tag ai canali</span>
              </button>
            </div>
          ) : (
            <>
              {/* Tag Filter Chips */}
              {tagMatchCounts.length > 0 && (
                <div
                  className={`flex items-center overflow-x-auto no-scrollbar ${
                    minimal ? 'gap-4 pb-1' : 'gap-2 pb-0.5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTag('Tutti')}
                    className={
                      minimal
                        ? `inline-flex items-center gap-1 pb-1 border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                            effectiveSelectedTag === 'Tutti'
                              ? 'border-pal-royal text-pal-deep dark:border-pal-amethyst dark:text-pal-mist'
                              : 'border-transparent text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                          }`
                        : `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                            effectiveSelectedTag === 'Tutti'
                              ? 'bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg'
                              : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30'
                          }`
                    }
                  >
                    <span>Tutti</span>
                    <span className="font-mono tabular-nums opacity-70">
                      {tagMatchedEntries.length}
                    </span>
                  </button>

                  {tagMatchCounts.map((item) => {
                    const active =
                      effectiveSelectedTag.toLowerCase() === item.label.toLowerCase();
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => setSelectedTag(item.label)}
                        className={
                          minimal
                            ? `inline-flex items-center gap-1 pb-1 border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                                active
                                  ? 'border-pal-royal text-pal-deep dark:border-pal-amethyst dark:text-pal-mist'
                                  : 'border-transparent text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist'
                              }`
                            : `inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                                active
                                  ? 'bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg'
                                  : 'bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30'
                              }`
                        }
                      >
                        {!minimal && <Tag className="w-3 h-3" />}
                        <span>{minimal ? `#${item.label}` : item.label}</span>
                        <span className="font-mono tabular-nums opacity-70">
                          {item.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredTagEntries.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 p-10 text-center space-y-2">
                  <h2 className="font-editorial text-xl font-semibold text-pal-deep dark:text-pal-mist">
                    {tagSearch.trim()
                      ? 'Nessun risultato trovato'
                      : 'Nessun post corrisponde ai tuoi tag'}
                  </h2>
                  <p className="text-sm text-pal-muted dark:text-pal-lilac">
                    {tagSearch.trim()
                      ? 'Prova a modificare o rimuovere la ricerca.'
                      : 'Appena un canale attivo pubblica un post con uno dei tuoi tag, apparirà qui.'}
                  </p>
                  {tagSearch.trim() ? (
                    <button
                      type="button"
                      onClick={() => setTagSearch('')}
                      className="mt-2 px-4 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors"
                    >
                      Mostra tutti i risultati
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onRefreshAll}
                      disabled={loading || activeChannels.length === 0}
                      className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                      <span>Aggiorna ora</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
                  {filteredTagEntries.map(({ post, matchedTags }, idx) => (
                    <TelegramPostCard
                      key={post.articleKey}
                      post={post}
                      idx={idx}
                      matchedTags={matchedTags}
                      showSource
                      isSaved={savedKeySet.has(post.articleKey)}
                      onToggleSave={onToggleSave}
                      onOpenPost={onOpenPost}
                      minimal={minimal}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
