import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  MoreVertical,
  Plus,
  Download,
  ExternalLink,
  List,
  RefreshCw,
  Search,
  Settings2,
  Tag,
} from 'lucide-react';
import { useBackHandler } from '../lib/backNavigation';
import {
  matchArticleAgainstTags,
  type NotificationSettings,
} from '../lib/notifications';
import {
  type TelegramChannel,
  type TelegramChannelStatus,
} from '../lib/telegram';
import { formatFriendlyError } from '../lib/statusFormatting';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
} from '../types/feed';
import { AppIcon } from './FeedMiaoLogo';
import { SourceFavicon } from './ArticleImage';
import { DiscoverCard } from './DiscoverCard';
import {
  SectionEmptyState,
  SectionErrorBanner,
  SectionLoadingState,
} from './SectionState';
import { TelegramImportModal } from './TelegramImportModal';
import { TelegramManagePanel } from './TelegramManagePanel';

interface TelegramViewProps {
  prefillUrl?: string;
  onPrefillConsumed?: () => void;
  channels: TelegramChannel[];
  statuses: Record<string, TelegramChannelStatus>;
  postsByChannel: Record<string, Article[]>;
  loading: boolean;
  lastUpdated?: string | null;
  globalTags: string[];
  notificationSettings: NotificationSettings;
  onUpdateNotificationSettings: (next: NotificationSettings) => void;
  savedKeySet: ReadonlySet<string>;
  onToggleSave: (article: Article) => void;
  onSummarize?: (article: Article) => void;
  onExternalRead?: (article: Article) => void;
  onRefreshAll: () => void;
  onAddChannel: (channel: TelegramChannel, initialPosts: Article[]) => void;
  onUpdateChannel: (channelId: string, patch: Partial<TelegramChannel>) => void;
  onRemoveChannel: (channelId: string) => void;
  onOpenPost: (article: Article) => void;
  minimal?: boolean;
  showAppIcon?: boolean;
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

export function TelegramView({
  prefillUrl,
  onPrefillConsumed,
  channels,
  statuses,
  postsByChannel,
  loading,
  lastUpdated,
  globalTags,
  notificationSettings,
  onUpdateNotificationSettings,
  savedKeySet,
  onToggleSave,
  onSummarize,
  onExternalRead,
  onRefreshAll,
  onAddChannel,
  onUpdateChannel,
  onRemoveChannel,
  onOpenPost,
  minimal = false,
  showAppIcon = true,
}: TelegramViewProps) {
  const [section, setSection] = useState<'channels' | 'tags'>('channels');
  const [mode, setMode] = useState<'browse' | 'manage' | 'add' | 'channel'>(prefillUrl ? 'add' : 'browse');
  const [channelPrefill, setChannelPrefill] = useState(prefillUrl ?? '');
  const [openedChannelId, setOpenedChannelId] = useState<string | null>(null);
  const [managedChannelId, setManagedChannelId] = useState<string | null>(null);
  const [channelFilter, setChannelFilter] = useState<'all' | 'active' | 'paused' | 'error'>('all');
  const [channelSearch, setChannelSearch] = useState('');
  const [postSearch, setPostSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('Tutti');
  const [tagSearch, setTagSearch] = useState('');
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (!prefillUrl) return;
    setChannelPrefill(prefillUrl);
    setOpenedChannelId(null);
    setSection('channels');
    setMode('add');
    onPrefillConsumed?.();
  }, [prefillUrl, onPrefillConsumed]);

  const canGoBackInTelegram =
    (mode !== 'browse' && channels.length > 0) ||
    openedChannelId !== null ||
    section === 'tags';

  useBackHandler(canGoBackInTelegram, 50, () => {
    if (mode !== 'browse' && channels.length > 0) {
      setChannelPrefill('');
      setMode('browse');
      return true;
    }
    if (openedChannelId !== null) {
      setOpenedChannelId(null);
      setPostSearch('');
      setMode('browse');
      return true;
    }
    if (section === 'tags') {
      setSection('channels');
      return true;
    }
    return false;
  });

  const activeChannels = useMemo(
    () => channels.filter((ch) => ch.enabled),
    [channels]
  );

  const failedActiveChannels = useMemo(
    () =>
      activeChannels.filter((ch) => statuses[ch.id] && !statuses[ch.id].ok),
    [activeChannels, statuses]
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
    return channels.filter((ch) => {
      if (channelFilter === 'active' && !ch.enabled) return false;
      if (channelFilter === 'paused' && ch.enabled) return false;
      if (channelFilter === 'error' && (!ch.enabled || !statuses[ch.id] || statuses[ch.id].ok)) return false;
      const hay = `${ch.name} ${ch.username} ${ch.description} ${ch.tags.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [channels, channelSearch, channelFilter, statuses]);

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
  if (channels.length === 0 || mode !== 'browse') {
    return (
      <section className="space-y-5 max-w-3xl mx-auto">
        <div className="space-y-3">
          {channels.length > 0 && (
            <button
              type="button"
              onClick={() => { setChannelPrefill(''); setMode('browse'); }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Torna a Telegram</span>
            </button>
          )}

          <div className="flex items-center gap-3.5 min-w-0">
            {showAppIcon && channels.length === 0 && (
              <AppIcon
                width={46}
                height={46}
                className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl shadow-xs shrink-0 select-none"
              />
            )}
            <div className="min-w-0">
              {channels.length === 0 ? (
                <>
                  <p className="text-xs font-medium leading-4 text-pal-muted dark:text-pal-lilac truncate">
                    Canali pubblici e avvisi sui tag
                  </p>
                  <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
                    Telegram
                  </h1>
                </>
              ) : (
                <>
                  <h1 className="font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist">
                    {mode === 'add' ? 'Aggiungi canale' : mode === 'channel' ? 'Gestisci canale' : 'Gestisci canali'}
                  </h1>
                  <p className="mt-1 text-xs text-pal-muted dark:text-pal-lilac">
                    {mode === 'channel' ? 'Modifica le preferenze senza rimuovere il canale.' : mode === 'add' ? 'Inserisci il link del canale pubblico.' : 'Canali, parole chiave e notifiche push.'}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>

        {channels.length === 0 && <button type="button" className="min-h-[44px] text-sm font-semibold text-pal-royal dark:text-pal-lilac" onClick={() => setMode(mode === 'manage' ? 'browse' : 'manage')}>{mode === 'manage' ? 'Torna ad aggiungi canale' : 'Impostazioni avvisi e tag'}</button>}
        <TelegramManagePanel
          key={mode + ":" + (managedChannelId ?? "") + ":" + channelPrefill}
          initialChannelInput={mode === 'add' ? channelPrefill : undefined}
          variant={mode === 'channel' ? 'channel' : mode === 'add' || (channels.length === 0 && mode === 'browse') ? 'add' : 'all'}
          selectedChannelId={managedChannelId ?? undefined}
          channels={channels}
          statuses={statuses}
          notificationSettings={notificationSettings}
          onUpdateNotificationSettings={onUpdateNotificationSettings}
          onAddChannel={onAddChannel}
          onUpdateChannel={onUpdateChannel}
          onRemoveChannel={(id) => { onRemoveChannel(id); if (mode === 'channel') setMode('browse'); }}
          onOpenImport={() => setImportOpen(true)}
          onOpenPostsAfterAdd={() => {
            setChannelPrefill('');
            setMode('browse');
            setSection('channels');
            setOpenedChannelId(null);
          }}
        />

        <TelegramImportModal
          open={importOpen}
          existingChannels={channels}
          onClose={() => setImportOpen(false)}
          onAddChannel={onAddChannel}
          onImported={() => {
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
      <section className="space-y-5 max-w-3xl mx-auto">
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
                {combinedTags.length > 0 && (
                  <div className={`mt-2 flex flex-wrap ${minimal ? 'gap-x-2.5 gap-y-1' : 'gap-1.5'}`}>
                    {combinedTags.map((tag) => {
                      const isChannelTag = openedChannel.tags.some(
                        (t) => t.toLowerCase() === tag.toLowerCase()
                      );
                      return minimal ? (
                        <span
                          key={tag}
                          title={isChannelTag ? 'Tag del canale' : 'Tag generale'}
                          className="text-[11px] font-medium text-pal-royal dark:text-pal-lilac"
                        >
                          #{tag}
                        </span>
                      ) : (
                        <span
                          key={tag}
                          title={isChannelTag ? 'Tag del canale' : 'Tag generale'}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold ${
                            isChannelTag
                              ? 'bg-pal-royal/10 dark:bg-pal-amethyst/22 text-pal-royal dark:text-pal-mist'
                              : 'bg-pal-lilac/35 dark:bg-pal-deep text-pal-deep dark:text-pal-lilac'
                          }`}
                        >
                          <Tag className="w-2.5 h-2.5" />
                          <span>{tag}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {allChannelPosts.length > 0 && (
                <div className="relative basis-full sm:basis-auto sm:flex-1 min-w-0">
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
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {st && !st.ok && openedChannel.enabled && (
          <SectionErrorBanner
            message={formatFriendlyError(
              st.error,
              'Canale temporaneamente non raggiungibile.'
            )}
            onRetry={onRefreshAll}
            retryLoading={loading}
          />
        )}

        {loading && allChannelPosts.length === 0 ? (
          <SectionLoadingState
            variant="cards"
            count={3}
            label="Caricamento post Telegram…"
          />
        ) : openedChannelPosts.length === 0 ? (
          <SectionEmptyState
            title={
              postSearch.trim()
                ? 'Nessun articolo trovato'
                : 'Nessun articolo disponibile'
            }
            description={
              postSearch.trim()
                ? 'Prova a modificare o rimuovere la ricerca.'
                : !openedChannel.enabled
                  ? 'Questo canale è in pausa. Riattivalo dalle Opzioni per scaricare nuovi post.'
                  : 'Tocca Aggiorna per scaricare gli ultimi post pubblicati dal canale.'
            }
            actionLabel={
              postSearch.trim()
                ? 'Mostra tutti i post'
                : openedChannel.enabled
                  ? 'Aggiorna ora'
                  : undefined
            }
            onAction={
              postSearch.trim()
                ? () => setPostSearch('')
                : openedChannel.enabled
                  ? onRefreshAll
                  : undefined
            }
            actionLoading={!postSearch.trim() && loading}
          />
        ) : (
          <div className={minimal ? 'space-y-0' : 'space-y-4'}>
            {openedChannelPosts.map((post, idx) => {
              const matched =
                combinedTags.length > 0
                  ? matchArticleAgainstTags(post, combinedTags)
                  : [];
              return (
                <DiscoverCard
                  key={post.articleKey}
                  article={post}
                  variant={idx === 0 ? 'lead' : 'compact'}
                  paletteIndex={idx}
                  minimal={minimal}
                  matchedTags={matched}
                  saved={savedKeySet.has(post.articleKey)}
                  onToggleSave={onToggleSave}
                  onSummarize={onSummarize}
                  onOpen={onOpenPost}
                  onExternalRead={onExternalRead}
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
    <section className="space-y-5 max-w-3xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {showAppIcon && (
            <AppIcon
              width={46}
              height={46}
              className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl shadow-xs shrink-0 select-none"
            />
          )}
          <div className="min-w-0">
            <p className="text-xs font-medium leading-4 text-pal-muted dark:text-pal-lilac truncate">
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
              {lastUpdated && (
                <>
                  <span aria-hidden="true" className="mx-2">
                    ·
                  </span>
                  <span>Aggiornato {formatRelativeTimeIt(lastUpdated)}</span>
                </>
              )}
            </p>
            <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
              Telegram
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {section === 'channels' && (
            <div className="relative basis-full sm:basis-auto sm:flex-1 min-w-0">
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
            <div className="relative basis-full sm:basis-auto sm:flex-1 min-w-0">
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
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            aria-label="Importa canali da Telegram"
            title="Importa canali da Telegram"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Importa</span>
          </button>

          <button type="button" onClick={() => { setChannelPrefill(''); setMode('add'); window.scrollTo({top: 0, behavior: 'auto'}); }} className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-pal-mist dark:text-pal-dark-bg text-xs font-semibold"><Plus className="w-4 h-4" /> Aggiungi canale</button>
          <button
            type="button"
            onClick={() => setMode('manage')}
            aria-label="Gestisci canali Telegram"
            title="Gestisci canali, tag e notifiche"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 transition-colors whitespace-nowrap"
          >
            <Settings2 className="w-4 h-4" />
            <span>Gestisci avvisi</span>
          </button>
        </div>
      </div>

      {failedActiveChannels.length > 0 && (
        <SectionErrorBanner
          message={
            failedActiveChannels.length === 1
              ? `Il canale «${failedActiveChannels[0].name}» non ha risposto nell’ultimo aggiornamento.`
              : `${failedActiveChannels.length} canali Telegram non hanno risposto nell’ultimo aggiornamento.`
          }
          detail={
            failedActiveChannels.length === 1
              ? formatFriendlyError(
                  statuses[failedActiveChannels[0].id]?.error,
                  'Canale temporaneamente non raggiungibile.'
                )
              : 'Gli ultimi messaggi salvati restano disponibili qui sotto.'
          }
          onRetry={onRefreshAll}
          retryLoading={loading}
        />
      )}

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

      {section === 'channels' && <div className="grid grid-cols-4 gap-1.5">{([['all','Tutti'],['active','Attivi'],['paused','In pausa'],['error','Errori']] as const).map(([id,label]) => <button key={id} type="button" aria-pressed={channelFilter === id} onClick={() => setChannelFilter(id)} className={'min-h-[44px] rounded-xl text-xs font-semibold px-1 break-words ' + (channelFilter === id ? 'bg-pal-royal dark:bg-pal-amethyst text-pal-mist dark:text-pal-dark-bg' : 'bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist border border-pal-lilac/70')}>{label}</button>)}</div>}
      {section === 'channels' ? (
        loading && Object.keys(postsByChannel).length === 0 ? (
          <SectionLoadingState
            variant="compact"
            label="Aggiornamento canali Telegram…"
          />
        ) : filteredChannels.length === 0 ? (
          <SectionEmptyState
            title="Nessun canale trovato"
            description="Cambia filtro o ricerca per rivedere tutti i canali."
            actionLabel="Mostra tutti"
            onAction={() => { setChannelSearch(''); setChannelFilter('all'); }}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {filteredChannels.map((ch) => {
              const channelPosts = sortPostsNewestFirst(postsByChannel[ch.id]);
              const latestPost = channelPosts[0];
              const latestTime = latestPost?.publishedAt
                ? formatRelativeTimeIt(latestPost.publishedAt)
                : '';
              const st = statuses[ch.id];

              return (
                <div key={ch.id} className="flex items-center rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/75 dark:border-pal-amethyst/25">
                <button
                  type="button"
                  onClick={() => handleOpenChannel(ch.id)}
                  className={`group flex-1 min-w-0 rounded-2xl p-3 flex items-center justify-between gap-2 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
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

                </button>
                <button type="button" aria-label={"Gestisci " + ch.name} onClick={() => { setManagedChannelId(ch.id); setMode('channel'); window.scrollTo({top: 0, behavior: 'auto'}); }} className="min-w-[44px] min-h-[44px] flex items-center justify-center text-pal-royal dark:text-pal-lilac"><MoreVertical className="w-5 h-5" /></button>
                </div>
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
                <SectionEmptyState
                  title={
                    tagSearch.trim()
                      ? 'Nessun risultato trovato'
                      : 'Nessun post corrisponde ai tuoi tag'
                  }
                  description={
                    tagSearch.trim()
                      ? 'Prova a modificare o rimuovere la ricerca.'
                      : 'Appena un canale attivo pubblica un post con uno dei tuoi tag, apparirà qui.'
                  }
                  actionLabel={
                    tagSearch.trim() ? 'Mostra tutti i risultati' : 'Aggiorna ora'
                  }
                  onAction={
                    tagSearch.trim() ? () => setTagSearch('') : onRefreshAll
                  }
                  actionDisabled={!tagSearch.trim() && activeChannels.length === 0}
                  actionLoading={!tagSearch.trim() && loading}
                />
              ) : (
                <div className={minimal ? 'space-y-0' : 'space-y-4'}>
                  {filteredTagEntries.map(({ post, matchedTags }, idx) => (
                    <DiscoverCard
                      key={post.articleKey}
                      article={post}
                      variant={idx === 0 ? 'lead' : 'compact'}
                      paletteIndex={idx}
                      minimal={minimal}
                      matchedTags={matchedTags}
                      saved={savedKeySet.has(post.articleKey)}
                      onToggleSave={onToggleSave}
                      onSummarize={onSummarize}
                      onOpen={onOpenPost}
                      onExternalRead={onExternalRead}
                      onFilterSource={(feedId) => {
                        const target = channels.find((c) => c.id === feedId);
                        if (target) handleOpenChannel(target.id);
                      }}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <TelegramImportModal
        open={importOpen}
        existingChannels={channels}
        onClose={() => setImportOpen(false)}
        onAddChannel={onAddChannel}
      />
    </section>
  );
}
