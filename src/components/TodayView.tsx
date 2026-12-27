import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowDown, ArrowRight, ArrowUp, BarChart3, Bookmark, ChevronRight, ImageDown, MoreHorizontal, Newspaper, Play, Rss, Search, Send, Settings, SlidersHorizontal, Tag, X } from 'lucide-react';
import { useImageLoadingPolicy } from '../lib/performancePrefs';
import { DASHBOARD_SECTION_META, PLATFORM_LABELS, formatItalianDateHeader, moveDashboardSection, moveDashboardPlatform, selectAmazonPriceDrops, summarizeFeedHealth, summarizeTodayNews, type DashboardPreferences, type DashboardSectionId, type DashboardPlatform, type NewsPlatform, type TodayHighlight } from '../lib/dashboardPrefs';
import type { AmazonProduct } from '../lib/amazon';
import { formatRelativeTimeIt, isSafeHttpUrl, type Article, type FeedFetchStatus, type FeedSource } from '../types/feed';
import { SwipeArticleCard } from './SwipeArticleCard';
import type { DigestSnapshot } from '../lib/digestNotification';
import type { NavVisibility } from '../lib/statusFormatting';

export type MediaPlatform = NewsPlatform;
interface TodayViewProps {
  articles: readonly Article[];
  telegramPosts: readonly Article[];
  youtubeVideos: readonly Article[];
  telegramChannelsCount: number;
  youtubeChannelsCount: number;
  feeds: readonly FeedSource[];
  feedStatuses: Record<string, FeedFetchStatus>;
  amazonProducts: readonly AmazonProduct[];
  savedArticles: readonly Article[];
  savedKeySet: Set<string>;
  readKeySet: Set<string>;
  highlightTags: readonly string[];
  navVisibility: NavVisibility;
  latestDigest: DigestSnapshot | null;
  onOpenDigest: (digest: DigestSnapshot) => void;
  onToggleRead: (article: Article) => void;
  onArticleActions: (article: Article) => void;
  dashboardPrefs: DashboardPreferences;
  onUpdateDashboardPrefs: (next: DashboardPreferences) => void;
  onOpenSearch: () => void;
  onOpenReadingStats: () => void;
  onOpenSettings: () => void;
  onOpenUnread: (platform?: 'all' | MediaPlatform) => void;
  onOpenFeed: (platform?: 'all' | MediaPlatform) => void;
  onOpenSources: (tab?: DashboardPlatform) => void;
  onOpenSaved: () => void;
  onOpenArticle: (article: Article) => void;
  onToggleSave: (article: Article) => void;
  onSelectSourceShortcut: (feedId: string) => void;
  onRetryFeeds: () => void;
}

const TILE_STYLE: Record<DashboardPlatform,string> = {
  rss:'bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300',
  telegram:'bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
  youtube:'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300',
  amazon:'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
};
const CARD = 'bg-white dark:bg-pal-dark-card border border-black/[0.06] dark:border-white/[0.08]';
function PlatformIcon({platform,className='w-5 h-5'}:{platform:DashboardPlatform;className?:string}) {
  if(platform==='telegram') return <Send aria-hidden="true" className={className}/>;
  if(platform==='youtube') return <Play aria-hidden="true" className={className} fill="currentColor"/>;
  if(platform==='amazon') return <Tag aria-hidden="true" className={className}/>;
  return <Rss aria-hidden="true" className={className}/>;
}
function SafeThumb({src,alt,platform,autoLoad,onOpen}:{src?:string;alt:string;platform:MediaPlatform;autoLoad:boolean;onOpen:()=>void}) {
  const [broken,setBroken]=useState(false);
  const [manual,setManual]=useState(false);
  const safe=src&&isSafeHttpUrl(src)&&!broken;
  const frame='w-[74px] sm:w-[94px] h-[62px] sm:h-[74px] rounded-xl shrink-0 overflow-hidden flex items-center justify-center';
  if(!safe) return <button type="button" aria-label={alt} onClick={onOpen} className={`${frame} ${TILE_STYLE[platform]}`}><PlatformIcon platform={platform}/></button>;
  if(!autoLoad&&!manual) return <button type="button" data-no-article-gesture aria-label={`Carica immagine: ${alt}`} onClick={()=>setManual(true)} className={`${frame} flex-col gap-1 bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst`}><ImageDown className="w-5 h-5"/><span className="text-[10px]">Carica</span></button>;
  return <button type="button" aria-label={alt} onClick={onOpen} className={`${frame} relative bg-pal-lilac/25 dark:bg-white/5`}><img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setBroken(true)} className="w-full h-full object-cover"/>
    {platform==='youtube'&&<span className="absolute inset-0 flex items-center justify-center bg-black/15"><Play className="w-5 h-5 text-white fill-current drop-shadow"/></span>}</button>;
}
function HighlightRow({item,saved,read,autoLoad,onOpen,onRead,onSave,onActions}:{item:TodayHighlight;saved:boolean;read:boolean;autoLoad:boolean;onOpen:()=>void;onRead:()=>void;onSave:()=>void;onActions:()=>void}) {
  const {article,platform,keywordBoost}=item;
  return <SwipeArticleCard minimal read={read} saved={saved} onToggleRead={onRead} onToggleSave={onSave} onLongPress={onActions}>
    <article className="flex items-center gap-3 p-3">
      <SafeThumb key={article.imageUrl||'none'} src={article.imageUrl} alt={article.title} platform={platform} autoLoad={autoLoad} onOpen={onOpen}/>
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left py-1">
        <p className="text-[11px] flex items-center gap-1.5 text-pal-muted dark:text-pal-lilac/85"><span className="truncate">{article.sourceName}</span><span className="whitespace-nowrap">· {formatRelativeTimeIt(article.publishedAt)}</span></p>
        <h3 className="text-[14px] sm:text-[15px] leading-snug font-semibold text-pal-deep dark:text-pal-mist line-clamp-2 mt-1">{article.title}</h3>
        {keywordBoost&&<span className="text-[10px] font-medium text-pal-royal dark:text-pal-amethyst">Parola chiave</span>}
      </button>
      <span className="flex flex-col shrink-0 -mr-1">
        <button type="button" data-no-article-gesture onClick={onSave} aria-label={saved?'Rimuovi dai salvati':'Salva articolo'} className={`w-10 h-9 flex items-center justify-center rounded-lg ${saved?'text-pal-royal dark:text-pal-amethyst':'text-pal-muted dark:text-pal-lilac/80'}`}><Bookmark className={`w-[18px] h-[18px] ${saved?'fill-current':''}`}/></button>
        <button type="button" data-no-article-gesture onClick={onActions} aria-label="Altre azioni articolo" className="w-10 h-9 flex items-center justify-center rounded-lg text-pal-muted dark:text-pal-lilac/80"><MoreHorizontal className="w-5 h-5"/></button>
      </span>
    </article>
  </SwipeArticleCard>;
}
function CustomRow({label,enabled,onToggle,onUp,onDown,first,last}:{label:string;enabled:boolean;onToggle:()=>void;onUp:()=>void;onDown:()=>void;first:boolean;last:boolean}) {
  return <div className="flex items-center gap-2 min-h-[50px] py-1">
    <button type="button" role="switch" aria-label={label} aria-checked={enabled} onClick={onToggle} className="flex items-center min-w-0 flex-1 gap-3 text-left">
      <span aria-hidden="true" className={`h-5 w-9 rounded-full relative shrink-0 ${enabled?'bg-pal-royal dark:bg-pal-amethyst':'bg-black/15 dark:bg-white/20'}`}><span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white dark:bg-pal-dark-bg transition-transform ${enabled?'translate-x-4':''}`}/></span><span className="font-medium text-sm">{label}</span>
    </button>
    <button type="button" onClick={onUp} disabled={first} aria-label={`Sposta ${label} in alto`} className="w-10 h-10 rounded-lg flex items-center justify-center text-pal-muted dark:text-pal-lilac disabled:opacity-30"><ArrowUp className="w-4 h-4"/></button>
    <button type="button" onClick={onDown} disabled={last} aria-label={`Sposta ${label} in basso`} className="w-10 h-10 rounded-lg flex items-center justify-center text-pal-muted dark:text-pal-lilac disabled:opacity-30"><ArrowDown className="w-4 h-4"/></button>
  </div>;
}

export function TodayView(p:TodayViewProps) {
  const {dashboardPrefs:prefs,onUpdateDashboardPrefs:change,readKeySet,savedKeySet}=p;
  const [customizing,setCustomizing]=useState(false);
  const [now,setNow]=useState(()=>new Date());
  const {autoLoad}=useImageLoadingPolicy();
  useEffect(()=>{
    const update=()=>{if(document.visibilityState==='visible')setNow(new Date())};
    const timer=window.setInterval(update,60_000);
    window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update)};
  },[]);
  const summary=useMemo(()=>summarizeTodayNews({rss:p.articles,telegram:p.navVisibility.telegram?p.telegramPosts:[],youtube:p.navVisibility.youtube?p.youtubeVideos:[]},readKeySet,p.highlightTags),[p.articles,p.telegramPosts,p.youtubeVideos,p.navVisibility.telegram,p.navVisibility.youtube,readKeySet,p.highlightTags]);
  const health=useMemo(()=>summarizeFeedHealth(p.feeds,p.feedStatuses),[p.feeds,p.feedStatuses]);
  const drops=useMemo(()=>selectAmazonPriceDrops(p.amazonProducts),[p.amazonProducts]);
  const enabledRss=p.feeds.filter(f=>f.enabled);
  const activePlatforms=prefs.platformOrder.filter(platform=>prefs.visiblePlatforms[platform]&&(platform==='rss'||p.navVisibility[platform]));
  const platformCount=(platform:DashboardPlatform)=>platform==='rss'?enabledRss.length:platform==='telegram'?p.telegramChannelsCount:platform==='youtube'?p.youtubeChannelsCount:p.amazonProducts.filter(product=>product.enabled).length;
  const tileText=(platform:DashboardPlatform)=>{
    if(!platformCount(platform))return platform==='amazon'?'Aggiungi prodotti':'Aggiungi fonti';
    if(platform==='amazon')return drops.length===1?'1 prezzo in calo':`${drops.length} prezzi in calo`;
    const n=summary.counts[platform];
    if(platform==='youtube')return n===1?'1 video da vedere':`${n} video da vedere`;
    if(platform==='telegram')return n===1?'1 aggiornamento':`${n} aggiornamenti`;
    return n===1?'1 da leggere':`${n} da leggere`;
  };
  const openTile=(platform:DashboardPlatform)=>{
    if(platform==='amazon'||!platformCount(platform))p.onOpenSources(platform);
    else if(summary.counts[platform])p.onOpenUnread(platform);
    else p.onOpenFeed(platform);
  };
  const renderSection=(id:DashboardSectionId):ReactNode=>{
    if(!prefs.visibleSections[id])return null;
    if(id==='unread')return <button key={id} type="button" onClick={()=>p.onOpenUnread('all')} className={`w-full rounded-2xl p-4 flex items-center justify-between gap-3 text-left ${CARD}`}><span><span className="block font-bold tabular-nums text-pal-royal dark:text-pal-amethyst text-[32px] leading-tight">{summary.unreadCount}</span><span className="text-sm font-medium">Notizie da leggere</span></span><span className="w-11 h-11 flex items-center justify-center rounded-xl bg-pal-lilac/40 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst"><ArrowRight className="w-5 h-5"/></span></button>;
    if(id==='sources'&&activePlatforms.length)return <section key={id} className="space-y-2" aria-label="Le tue fonti"><h2 className="font-editorial text-[18px] font-semibold px-1">Le tue fonti</h2><div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">{activePlatforms.map(platform=><button type="button" key={platform} onClick={()=>openTile(platform)} className={`rounded-2xl p-3 text-left min-w-0 space-y-2 ${CARD}`}><span className="flex items-center justify-between gap-2"><span className={`w-10 h-10 rounded-xl flex items-center justify-center ${TILE_STYLE[platform]}`}><PlatformIcon platform={platform}/></span><ChevronRight className="w-4 h-4 text-pal-muted dark:text-pal-lilac/70"/></span><span className="block text-sm font-semibold">{PLATFORM_LABELS[platform]}</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/85 break-words">{tileText(platform)}</span></button>)}</div></section>;
    if(id==='digest'&&p.latestDigest){const digest=p.latestDigest;const date=new Intl.DateTimeFormat('it-IT',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(digest.createdAt));return <button key={id} type="button" onClick={()=>p.onOpenDigest(digest)} className="w-full rounded-2xl bg-pal-lilac/35 dark:bg-pal-amethyst/10 p-3.5 flex items-center gap-3 text-left"><span className="w-11 h-11 rounded-xl bg-white/80 dark:bg-white/10 flex items-center justify-center text-pal-royal dark:text-pal-amethyst"><Newspaper className="w-5 h-5"/></span><span className="flex-1 min-w-0"><span className="block text-sm font-semibold">{digest.scheduled?'Il tuo digest':'Anteprima digest'}</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/85 mt-1">{digest.items.length? `${digest.items.length} ${digest.items.length===1?'notizia':'notizie'} · `:''}{date}</span></span><ChevronRight className="w-4 h-4 text-pal-royal dark:text-pal-amethyst"/></button>}
    if(id==='highlights')return <section key={id} aria-label="In evidenza" className="space-y-2"><div className="flex items-center justify-between px-1"><h2 className="font-editorial text-[18px] font-semibold">In evidenza</h2><button type="button" onClick={()=>p.onOpenUnread('all')} className="text-xs font-semibold min-h-[40px] px-2 text-pal-royal dark:text-pal-amethyst">Tutte <ChevronRight className="inline w-3.5 h-3.5"/></button></div><div className={`rounded-2xl overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08] ${CARD}`}>{summary.highlights.length?summary.highlights.map(item=><HighlightRow key={item.article.articleKey} item={item} autoLoad={autoLoad} read={readKeySet.has(item.article.articleKey)} saved={savedKeySet.has(item.article.articleKey)} onOpen={()=>p.onOpenArticle(item.article)} onRead={()=>p.onToggleRead(item.article)} onSave={()=>p.onToggleSave(item.article)} onActions={()=>p.onArticleActions(item.article)}/>):<p className="p-4 text-sm text-pal-muted dark:text-pal-lilac/85">Nessuna nuova notizia da leggere.</p>}</div></section>;
    if(id==='continueReading'){const saved=p.savedArticles.filter(a=>!readKeySet.has(a.articleKey)).slice(0,3);if(!saved.length)return null;return <section key={id} className={`rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08] ${CARD}`}><button type="button" onClick={p.onOpenSaved} className="w-full p-3 flex items-center justify-between text-left font-semibold">Continua a leggere<ChevronRight className="w-4 h-4"/></button>{saved.map(article=><HighlightRow key={article.articleKey} item={{article,platform:'rss',keywordBoost:false,ts:0}} autoLoad={autoLoad} read={false} saved={true} onOpen={()=>p.onOpenArticle(article)} onRead={()=>p.onToggleRead(article)} onSave={()=>p.onToggleSave(article)} onActions={()=>p.onArticleActions(article)}/>)}</section>}
    if(id==='shortcuts'&&enabledRss.length)return <section key={id} className="space-y-2"><h2 className="font-editorial text-[18px] font-semibold">Fonti preferite</h2><div className="flex gap-2 overflow-x-auto no-scrollbar">{enabledRss.slice(0,6).map(feed=><button type="button" key={feed.id} onClick={()=>p.onSelectSourceShortcut(feed.id)} className={`min-h-[42px] shrink-0 px-3 rounded-xl text-sm ${CARD}`}>{feed.name}</button>)}</div></section>;
    return null;
  };
  const headBtn='w-11 h-11 rounded-xl flex items-center justify-center text-pal-royal dark:text-pal-amethyst hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06]';
  return <div className="space-y-4 pb-2">
    <header className="flex justify-between items-center gap-2"><h1 className="font-editorial text-[34px] sm:text-[38px] font-bold tracking-tight">Oggi</h1><div className="flex items-center gap-0.5 shrink-0"><button type="button" onClick={p.onOpenSearch} aria-label="Cerca in FeedMiao" className={headBtn}><Search className="w-5 h-5"/></button><button type="button" onClick={p.onOpenReadingStats} aria-label="Statistiche di lettura" className={headBtn}><BarChart3 className="w-5 h-5"/></button><button type="button" onClick={p.onOpenSettings} aria-label="Impostazioni" className={headBtn}><Settings className="w-5 h-5"/></button></div></header>
    <p className="-mt-2 text-sm text-pal-muted dark:text-pal-lilac">{formatItalianDateHeader(now)}</p>
    {health.failing.length>0&&<div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-3 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200"><AlertTriangle className="w-4 h-4 shrink-0"/><button type="button" onClick={()=>p.onOpenSources('rss')} className="flex-1 text-left font-medium">{health.failing.length===1?'1 fonte non risponde':`${health.failing.length} fonti non rispondono`}</button><button type="button" onClick={p.onRetryFeeds} className="min-h-[36px] px-2 font-semibold">Riprova</button></div>}
    {prefs.sectionOrder.map(renderSection)}
    <button type="button" onClick={()=>setCustomizing(v=>!v)} aria-expanded={customizing} className="mx-auto min-h-[44px] flex items-center gap-2 px-4 rounded-xl text-sm font-medium text-pal-muted dark:text-pal-lilac"><SlidersHorizontal className="w-4 h-4"/> Personalizza Oggi</button>
    {customizing&&<section aria-label="Personalizza Oggi" className={`rounded-2xl p-4 space-y-3 ${CARD}`}><div className="flex items-center justify-between"><h2 className="font-semibold">Sezioni visibili</h2><button type="button" aria-label="Chiudi personalizzazione" onClick={()=>setCustomizing(false)} className="w-10 h-10 flex items-center justify-center"><X className="w-5 h-5"/></button></div><div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">{prefs.sectionOrder.map((id,i)=><CustomRow key={id} label={DASHBOARD_SECTION_META[id].label} enabled={prefs.visibleSections[id]} onToggle={()=>change({...prefs,visibleSections:{...prefs.visibleSections,[id]:!prefs.visibleSections[id]}})} onUp={()=>change(moveDashboardSection(prefs,id,-1))} onDown={()=>change(moveDashboardSection(prefs,id,1))} first={i===0} last={i===prefs.sectionOrder.length-1}/>)}</div><h2 className="font-semibold pt-2">Schede delle fonti</h2><div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">{prefs.platformOrder.map((platform,i)=><CustomRow key={platform} label={PLATFORM_LABELS[platform]} enabled={prefs.visiblePlatforms[platform]} onToggle={()=>change({...prefs,visiblePlatforms:{...prefs.visiblePlatforms,[platform]:!prefs.visiblePlatforms[platform]}})} onUp={()=>change(moveDashboardPlatform(prefs,platform,-1))} onDown={()=>change(moveDashboardPlatform(prefs,platform,1))} first={i===0} last={i===prefs.platformOrder.length-1}/>)}</div><button type="button" onClick={()=>setCustomizing(false)} className="w-full min-h-[44px] rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm">Fine</button></section>}
  </div>;
}
