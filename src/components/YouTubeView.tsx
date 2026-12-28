import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Compass,
  ExternalLink,
  Mic,
  Play,
  Plus,
  Pencil,
  Pause,
  RefreshCw,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type {FeedEdit,FeedEditResult} from '../lib/feedEdit';
import {formatFriendlyError} from '../lib/statusFormatting';
import { ArticleCover } from './ArticleCover';
import { WindowedGrid } from './WindowedGrid';
import {useImageLoadingPolicy} from '../lib/performancePrefs';
import { AppIcon } from './FeedMiaoLogo';
import {
  SUGGESTED_YOUTUBE_CHANNELS,
  SUGGESTED_YOUTUBE_GROUPS,
  type SuggestedYouTubeChannel,
  type SuggestedYouTubeGroup,
  type YouTubeVideoItem,
} from '../lib/youtube';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
  type FeedSource,
  type FeedFetchStatus,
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
  statuses:Record<string,FeedFetchStatus>;
  onToggleFeed:(feed:FeedSource)=>void;
  onRenameFeed:(original:FeedSource,edit:FeedEdit)=>FeedEditResult;
  videos: YouTubeVideoItem[];
  loading: boolean;
  loadError: string | null;
  lastUpdated: string | null;
  onRefresh: (force?: boolean) => Promise<void>;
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
  onRemoveFeed, statuses, onToggleFeed, onRenameFeed,
  videos, loading, loadError, lastUpdated, onRefresh: loadChannels,
  minimal = false,
  showAppIcon = true,
}: YouTubeViewProps) {
  const {autoLoad}=useImageLoadingPolicy();
  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showManageChannels, setShowManageChannels] = useState(false);
  const [manageSearch,setManageSearch]=useState('');
  const [manageFilter,setManageFilter]=useState<'all'|'active'|'paused'|'error'>('all');
  const [editing,setEditing]=useState<{original:FeedSource;name:string}|null>(null);
  const [manageError,setManageError]=useState('');
  const [confirmId,setConfirmId]=useState<string|null>(null);
  const activeCount=youtubeFeeds.filter(f=>f.enabled).length;
  const counts={all:youtubeFeeds.length,active:activeCount,paused:youtubeFeeds.length-activeCount,error:youtubeFeeds.filter(f=>f.enabled&&statuses[f.id]?.ok===false).length};
  const managed=youtubeFeeds.filter(f=>f.name.toLowerCase().includes(manageSearch.trim().toLowerCase())&&(manageFilter==='all'||(manageFilter==='active'&&f.enabled)||(manageFilter==='paused'&&!f.enabled)||(manageFilter==='error'&&f.enabled&&statuses[f.id]?.ok===false)));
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

  useEffect(() => {
    if (
      selectedChannelId !== 'all' &&
      !youtubeFeeds.some((f) => f.id === selectedChannelId && f.enabled)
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
            <AppIcon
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
            disabled={loading || activeCount === 0}
            aria-label="Aggiorna video YouTube"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 disabled:opacity-50 transition-colors"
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

      {/* Manage followed channels without losing subscriptions or saved videos. */}
      {youtubeFeeds.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 overflow-hidden">
          <button type="button" aria-expanded={showManageChannels} onClick={()=>setShowManageChannels(v=>!v)} className="w-full px-4 py-3 min-h-[48px] flex items-center justify-between gap-2 text-sm font-semibold text-left">
            <span>Canali seguiti · {activeCount} attivi</span><span className="text-pal-royal dark:text-pal-lilac">{showManageChannels?'Chiudi':'Gestisci'}</span>
          </button>
          {showManageChannels&&<div className="border-t border-pal-lilac/60 dark:border-white/10 p-3 space-y-3">
            <input type="search" aria-label="Cerca canale seguito" placeholder="Cerca canale seguito…" value={manageSearch} onChange={e=>setManageSearch(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-pal-lilac/80 dark:border-white/15 bg-transparent p-2 text-sm"/>
            <div className="flex flex-wrap gap-1">{(['all','active','paused','error'] as const).map(f=><button type="button" key={f} aria-pressed={manageFilter===f} onClick={()=>setManageFilter(f)} className={'min-h-[44px] px-2 rounded-lg text-xs font-semibold '+(manageFilter===f?'fm-nav-selected bg-pal-lilac dark:bg-pal-amethyst/25':'border border-pal-lilac/55 dark:border-white/10')}>{({all:'Tutti',active:'Attivi',paused:'In pausa',error:'Errori'})[f]} {counts[f]}</button>)}</div>
            {managed.length===0&&<p role="status" className="text-sm text-pal-muted">Nessun canale corrispondente.</p>}
            {managed.map(feed=><div key={feed.id} className="border border-pal-lilac/55 dark:border-white/10 rounded-xl p-3 space-y-2">
              <div className="flex items-start gap-2 justify-between"><div className="min-w-0"><p className="font-semibold break-words">{feed.name}</p><p className="text-xs text-pal-muted dark:text-pal-lilac">{!feed.enabled?'In pausa':statuses[feed.id]?.ok===false?'Errore di aggiornamento':statuses[feed.id]?.ok?'Aggiornato':'Attivo'}</p></div>
              <button type="button" aria-label={(feed.enabled?'Metti in pausa ':'Riattiva ')+feed.name} aria-pressed={!feed.enabled} onClick={()=>onToggleFeed(feed)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-pal-lilac/55 dark:border-white/10">{feed.enabled?<Pause size={18}/>:<Play size={18}/>}</button></div>
              {feed.enabled&&statuses[feed.id]?.ok===false&&<p className="text-xs text-amber-700 dark:text-amber-300">{formatFriendlyError(statuses[feed.id].error,'Canale temporaneamente non raggiungibile.')}</p>}
              {editing?.original.id===feed.id?<form className="space-y-2" onSubmit={e=>{e.preventDefault();const result=onRenameFeed(editing.original,{name:editing.name,url:editing.original.url});if(result.ok){setEditing(null);setManageError('');}else setManageError(result.error);}}>
                <label className="text-sm">Nome del canale<input className="mt-1 w-full min-h-[44px] rounded-lg border border-pal-lilac/60 dark:border-white/15 bg-transparent px-2" value={editing.name} maxLength={120} onChange={e=>setEditing({...editing,name:e.target.value})}/></label>
                {manageError&&<p role="alert" className="text-xs">{manageError}</p>}
                <div className="flex flex-wrap gap-2"><button type="submit" className="min-h-[44px] rounded-lg bg-pal-royal text-white px-3 dark:bg-pal-amethyst dark:text-pal-dark-bg">Salva</button><button type="button" onClick={()=>{setEditing(null);setManageError('');}} className="min-h-[44px] px-3">Annulla</button></div>
              </form>:<div className="flex gap-2 flex-wrap">
                <button type="button" onClick={()=>{setEditing({original:feed,name:feed.name});setManageError('');setConfirmId(null);}} className="min-h-[44px] inline-flex items-center gap-1 text-xs font-semibold px-2"><Pencil size={15}/> Rinomina</button>
                {isSafeHttpUrl(feed.siteUrl)&&<a href={feed.siteUrl} target="_blank" rel="noopener noreferrer" className="min-h-[44px] inline-flex items-center gap-1 text-xs font-semibold px-2"><ExternalLink size={15}/> Apri</a>}
                <button type="button" onClick={()=>setConfirmId(feed.id)} className="min-h-[44px] inline-flex items-center gap-1 text-xs text-rose-700 dark:text-rose-300 px-2"><Trash2 size={15}/> Rimuovi</button>
              </div>}
              {confirmId===feed.id&&<div role="group" aria-label={'Conferma rimozione '+feed.name} className="text-sm"><p>Rimuovere il canale dai seguiti? I video salvati restano disponibili.</p><div className="flex gap-2"><button type="button" className="min-h-[44px] px-2 text-rose-700 dark:text-rose-300 font-semibold" onClick={()=>{onRemoveFeed(feed.id);setConfirmId(null);}}>Conferma</button><button type="button" className="min-h-[44px] px-2" onClick={()=>setConfirmId(null)}>Annulla</button></div></div>}
            </div>)}
          </div>}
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
              aria-label="Cerca video o canali YouTube"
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
              aria-pressed={selectedChannelId==='all'}
              onClick={() => setSelectedChannelId('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                selectedChannelId === 'all'
                  ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                  : 'bg-white dark:bg-pal-dark-card border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-muted dark:text-pal-lilac hover:text-pal-deep'
              }`}
            >
              Tutti
            </button>
            {youtubeFeeds.filter(f=>f.enabled).map((feed) => {
              const active = selectedChannelId === feed.id;
              return (
                <button
                  key={feed.id}
                  type="button"
                  aria-pressed={active}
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
        <WindowedGrid items={filteredVideos} itemKey={video=>video.videoId} gridClassName="grid grid-cols-1 sm:grid-cols-2 gap-4" gapClassName="gap-4" estimatedRowHeight={300} twoColumnBreakpoint="sm" renderItem={video=>{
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
                <ArticleCover key={video.url} src={video.thumbnailUrl} title={video.title} autoLoad={autoLoad} href={safeUrl} className="block aspect-video bg-pal-deep overflow-hidden" fallback={<Video className="w-10 h-10 text-pal-mist/60"/>} overlay={<span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-black/15"><span className="h-11 w-11 rounded-full bg-black/70 text-white flex items-center justify-center"><Play className="w-5 h-5 fill-current ml-0.5"/></span></span>}/>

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
          }} />
      ) : youtubeFeeds.length > 0 && !loading ? (
        <SectionEmptyState
          title={
            activeCount===0?'Canali in pausa':searchQuery.trim()
              ? 'Nessun video trovato'
              : 'Nessun video disponibile'
          }
          description={
            activeCount===0?'Riattiva un canale per tornare a vedere i suoi video.':searchQuery.trim()
              ? 'Prova a rimuovere la ricerca per vedere tutti i video.'
              : 'Premi «Aggiorna ora» oppure verifica che il canale YouTube abbia video pubblici.'
          }
          actionLabel={activeCount===0?'Gestisci canali':searchQuery.trim() ? 'Mostra tutti' : 'Aggiorna ora'}
          onAction={
            activeCount===0?()=>setShowManageChannels(true):searchQuery.trim()
              ? () => setSearchQuery('')
              : () => void loadChannels(true)
          }
          actionLoading={!searchQuery.trim() && loading}
        />
      ) : null}
    </section>
  );
}
