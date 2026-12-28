import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, BarChart3, Bookmark, ChevronRight, MoreHorizontal, Newspaper, Play, Rss, Search, Send, Settings, SlidersHorizontal, Tag } from 'lucide-react';
import { recordScrollFrame } from '../lib/diagnosticCounters';
import { useImageLoadingPolicy } from '../lib/performancePrefs';
import { DASHBOARD_SECTION_META, PLATFORM_LABELS, formatItalianDateHeader, selectDashboardArticles, selectAmazonPriceDrops, summarizeFeedHealth, summarizeTodayNews, type DashboardPreferences, type DashboardSectionId, type DashboardPlatform, type NewsPlatform, type TodayHighlight } from '../lib/dashboardPrefs';
import { formatAmazonPrice, type AmazonProduct } from '../lib/amazon';
import { isTelegramFeedId } from '../lib/telegram';
import { DashboardEditor } from './DashboardEditor';
import { formatRelativeTimeIt, type Article, type FeedFetchStatus, type FeedSource } from '../types/feed';
import { AppIcon } from './FeedMiaoLogo';
import { ArticleCover } from './ArticleCover';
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
  onOpenAmazonProduct: (id:string) => void;
  onOpenArticle: (article: Article) => void;
  onImageResolved?:(key:string,url:string)=>void;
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
function HighlightRow({item,saved,read,autoLoad,compact,onOpen,onRead,onSave,onActions,onResolved}:{item:TodayHighlight;saved:boolean;read:boolean;autoLoad:boolean;compact?:boolean;onOpen:()=>void;onRead:()=>void;onSave:()=>void;onActions:()=>void;onResolved?:(url:string)=>void}) {
  const {article,platform,keywordBoost}=item;
  return <SwipeArticleCard minimal read={read} saved={saved} onToggleRead={onRead} onToggleSave={onSave} onLongPress={onActions}>
    <article className={`flex items-center gap-3 ${compact?'px-3 py-1':'p-3'}`}>
      {!compact&&<ArticleCover key={article.link} src={article.imageUrl} link={article.link} title={article.title} autoLoad={autoLoad} onOpen={onOpen} allowDiscovery={platform==='rss'} onResolved={onResolved} className="w-[74px] sm:w-[94px] h-[62px] sm:h-[74px] rounded-xl shrink-0 overflow-hidden" fallback={<PlatformIcon platform={platform}/>} overlay={platform==='youtube'?<span className="absolute inset-0 flex items-center justify-center bg-black/15"><Play className="w-5 h-5 text-white fill-current"/></span>:undefined}/>}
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
const MUTED='text-xs text-pal-muted dark:text-pal-lilac/85';
const DIVIDED=`rounded-2xl overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08] ${CARD}`;
const EMPTY_NEWS:Record<NewsPlatform,readonly Article[]>={rss:[],telegram:[],youtube:[]};

function SectionHeading({label,onOpen,half=false}:{label:string;onOpen?:()=>void;half?:boolean}){
  return <div className="flex items-center justify-between gap-1 px-1 min-h-[36px]">
    <h2 className={`font-editorial font-semibold min-w-0 break-words ${half?'text-[15px]':'text-[18px]'}`}>{label}</h2>
    {onOpen&&<button type="button" onClick={onOpen} aria-label={`Apri ${label}`} className="text-xs font-semibold min-h-[40px] min-w-[36px] text-pal-royal dark:text-pal-amethyst shrink-0">{!half&&'Tutti '}<ChevronRight className="inline w-4 h-4"/></button>}
  </div>;
}
function Empty({children}:{children:ReactNode}){
  return <p className={`rounded-2xl p-3 ${MUTED} ${CARD}`}>{children}</p>;
}
function articlePlatform(article:Article):NewsPlatform {
  if(isTelegramFeedId(article.feedId))return 'telegram';
  if(article.articleKey.startsWith('yt:')||article.feedId==='youtube')return 'youtube';
  return 'rss';
}
export function TodayView(p:TodayViewProps) {
  const [customizing,setCustomizing]=useState(false);
  const edit=(value:boolean)=>{setCustomizing(value);window.scrollTo({top:0,behavior:'auto'});};
  return customizing
    ? <DashboardEditor prefs={p.dashboardPrefs} onChange={p.onUpdateDashboardPrefs} onDone={()=>edit(false)}/>
    : <TodayDashboard {...p} onCustomize={()=>edit(true)}/>;
}

function TodayDashboard(p:TodayViewProps&{onCustomize:()=>void}) {
  const {dashboardPrefs:prefs,readKeySet,savedKeySet}=p;
  const v=prefs.visibleSections;
  const [now,setNow]=useState(()=>new Date());
  const {autoLoad}=useImageLoadingPolicy();
  useEffect(()=>{
    const update=()=>{if(document.visibilityState==='visible')setNow(new Date())};
    const timer=window.setInterval(update,60_000);
    window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update)};
  },[]);
  useEffect(()=>{
    let raf=0,last=0,until=0;
    const frame=(now:number)=>{
      raf=0;
      if(document.visibilityState!=='visible'||now>until){last=0;return;}
      if(last)recordScrollFrame(now-last);
      last=now;raf=requestAnimationFrame(frame);
    };
    const scroll=()=>{until=performance.now()+250;if(!raf){last=0;raf=requestAnimationFrame(frame);}};
    window.addEventListener('scroll',scroll,{passive:true});
    return()=>{window.removeEventListener('scroll',scroll);if(raf)cancelAnimationFrame(raf);};
  },[]);
  const news=useMemo(()=>({rss:p.articles,telegram:p.navVisibility.telegram?p.telegramPosts:EMPTY_NEWS.telegram,youtube:p.navVisibility.youtube?p.youtubeVideos:EMPTY_NEWS.youtube}),[p.articles,p.telegramPosts,p.youtubeVideos,p.navVisibility.telegram,p.navVisibility.youtube]);
  const summary=useMemo(()=>v.unread||v.sources||v.highlights?summarizeTodayNews(news,readKeySet,p.highlightTags,v.highlights):{unreadCount:0,counts:{rss:0,telegram:0,youtube:0},highlights:[]},[news,readKeySet,p.highlightTags,v.unread,v.sources,v.highlights]);
  const health=useMemo(()=>summarizeFeedHealth(p.feeds,p.feedStatuses),[p.feeds,p.feedStatuses]);
  const drops=useMemo(()=>p.navVisibility.amazon&&(v.amazon||(v.sources&&prefs.visiblePlatforms.amazon))?selectAmazonPriceDrops(p.amazonProducts):[],[p.amazonProducts,p.navVisibility.amazon,v.amazon,v.sources,prefs.visiblePlatforms.amazon]);
  const enabledRss=useMemo(()=>v.sources||v.shortcuts?p.feeds.filter(f=>f.enabled):[],[p.feeds,v.sources,v.shortcuts]);
  const enabledAmazonCount=useMemo(()=>v.sources&&prefs.visiblePlatforms.amazon&&p.navVisibility.amazon?p.amazonProducts.filter(product=>product.enabled).length:0,[v.sources,prefs.visiblePlatforms.amazon,p.navVisibility.amazon,p.amazonProducts]);
  const activePlatforms=prefs.platformOrder.filter(platform=>prefs.visiblePlatforms[platform]&&(platform==='rss'||p.navVisibility[platform]));
  const videos=useMemo(()=>v.youtube&&p.navVisibility.youtube?selectDashboardArticles({...EMPTY_NEWS,youtube:news.youtube},prefs.limits.youtube):[],[v.youtube,p.navVisibility.youtube,news.youtube,prefs.limits.youtube]);
  const telegram=useMemo(()=>v.telegram&&p.navVisibility.telegram?selectDashboardArticles({...EMPTY_NEWS,telegram:news.telegram},prefs.limits.telegram):[],[v.telegram,p.navVisibility.telegram,news.telegram,prefs.limits.telegram]);
  const topics=useMemo(()=>v.topics?selectDashboardArticles(news,prefs.limits.topics,p.highlightTags):[],[v.topics,news,prefs.limits.topics,p.highlightTags]);
  const savedContent=useMemo(()=>{
    const result:{saved:TodayHighlight[];unread:TodayHighlight[]}={saved:[],unread:[]};
    if(!v.saved&&!v.continueReading)return result;
    for(const article of p.savedArticles){
      const platform=articlePlatform(article);
      if(platform!=='rss'&&!p.navVisibility[platform])continue;
      const item={article,platform,keywordBoost:false,ts:0};
      if(v.saved&&result.saved.length<prefs.limits.saved)result.saved.push(item);
      if(v.continueReading&&result.unread.length<prefs.limits.continueReading&&!readKeySet.has(article.articleKey))result.unread.push(item);
      if((!v.saved||result.saved.length>=prefs.limits.saved)&&(!v.continueReading||result.unread.length>=prefs.limits.continueReading))break;
    }
    return result;
  },[p.savedArticles,p.navVisibility.telegram,p.navVisibility.youtube,v.saved,v.continueReading,prefs.limits.saved,prefs.limits.continueReading,readKeySet]);

  const platformCount=(platform:DashboardPlatform)=>platform==='rss'?enabledRss.length:platform==='telegram'?p.telegramChannelsCount:platform==='youtube'?p.youtubeChannelsCount:enabledAmazonCount;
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
  const renderArticleList=(id:DashboardSectionId,items:TodayHighlight[],empty:string,onOpen?:()=>void)=>{
    const half=prefs.sizes[id]==='half',compact=prefs.sizes[id]!=='full';
    return <section aria-label={DASHBOARD_SECTION_META[id].label} className="space-y-1">
      <SectionHeading label={DASHBOARD_SECTION_META[id].label} onOpen={onOpen} half={half}/>
      {items.length?<div className={DIVIDED}>{items.map(item=>half
        ? <button key={item.article.articleKey} type="button" onClick={()=>p.onOpenArticle(item.article)} className="w-full min-h-[48px] px-3 py-2 text-left"><span className={`block truncate ${MUTED}`}>{item.article.sourceName}</span><span className="block text-xs leading-snug font-semibold line-clamp-3 break-words">{item.article.title}</span></button>
        : <HighlightRow key={item.article.articleKey} item={item} compact={compact} autoLoad={autoLoad} read={readKeySet.has(item.article.articleKey)} saved={savedKeySet.has(item.article.articleKey)} onOpen={()=>p.onOpenArticle(item.article)} onRead={()=>p.onToggleRead(item.article)} onSave={()=>p.onToggleSave(item.article)} onActions={()=>p.onArticleActions(item.article)} onResolved={url=>p.onImageResolved?.(item.article.articleKey,url)}/>)}</div>:<Empty>{empty}</Empty>}
    </section>;
  };
  const renderSection=(id:DashboardSectionId):ReactNode=>{
    const size=prefs.sizes[id], half=size==='half', compact=size==='compact';
    if(id==='unread')return <button type="button" onClick={()=>p.onOpenUnread('all')} className={`w-full h-full rounded-2xl ${compact||half?'p-3':'p-4'} flex items-center justify-between gap-2 text-left ${CARD}`}><span className="min-w-0"><span className={`block font-bold tabular-nums text-pal-royal dark:text-pal-amethyst leading-tight ${compact||half?'text-[25px]':'text-[32px]'}`}>{summary.unreadCount}</span><span className="block text-sm font-medium break-words">Notizie da leggere</span></span><span className={`${half?'w-7 h-8':'w-11 h-11'} shrink-0 flex items-center justify-center rounded-xl bg-pal-lilac/40 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst`}><ArrowRight className="w-5 h-5"/></span></button>;
    if(id==='sources')return <section className="space-y-1" aria-label="Le tue fonti"><SectionHeading label="Le tue fonti" onOpen={()=>p.onOpenSources('rss')}/>{activePlatforms.length?<div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">{activePlatforms.map(platform=><button type="button" key={platform} onClick={()=>openTile(platform)} className={`rounded-2xl p-3 text-left min-w-0 ${compact?'space-y-1':'space-y-2'} ${CARD}`}><span className="flex items-center justify-between gap-2"><span className={`${compact?'w-7 h-7':'w-10 h-10'} rounded-xl flex items-center justify-center ${TILE_STYLE[platform]}`}><PlatformIcon platform={platform}/></span><ChevronRight className="w-4 h-4 text-pal-muted dark:text-pal-lilac/70"/></span><span className="block text-sm font-semibold">{PLATFORM_LABELS[platform]}</span><span className={`block break-words ${MUTED}`}>{tileText(platform)}</span></button>)}</div>:<Empty>Nessuna scheda fonte selezionata.</Empty>}</section>;
    if(id==='digest'){
      const digest=p.latestDigest;
      const date=digest?new Intl.DateTimeFormat('it-IT',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(digest.createdAt)):'';
      const inner=<>{!half&&<span className={`${compact?'w-8 h-8':'w-11 h-11'} shrink-0 rounded-xl bg-white/80 dark:bg-white/10 flex items-center justify-center text-pal-royal dark:text-pal-amethyst`}><Newspaper className="w-5 h-5"/></span>}<span className="flex-1 min-w-0"><span className="block text-sm font-semibold">{digest&&!digest.scheduled?'Anteprima digest':'Il tuo digest'}</span><span className={`block mt-1 break-words ${MUTED}`}>{digest?`${digest.items.length?digest.items.length+' '+(digest.items.length===1?'notizia':'notizie')+' · ':''}${date}`:'Nessun riepilogo ricevuto'}</span></span>{digest&&<ChevronRight className="w-4 h-4 shrink-0 text-pal-royal dark:text-pal-amethyst"/>}</>;
      const className=`w-full h-full rounded-2xl bg-pal-lilac/35 dark:bg-pal-amethyst/10 ${compact||half?'p-3':'p-3.5'} flex items-center gap-2 text-left`;
      return digest?<button type="button" onClick={()=>p.onOpenDigest(digest)} className={className}>{inner}</button>:<div className={className}>{inner}</div>;
    }
    if(id==='highlights')return renderArticleList(id,summary.highlights,'Nessuna nuova notizia da leggere.',()=>p.onOpenUnread('all'));
    if(id==='continueReading')return renderArticleList(id,savedContent.unread,'Nessun articolo da continuare.',p.onOpenSaved);
    if(id==='saved')return renderArticleList(id,savedContent.saved,'Nessun articolo salvato.',p.onOpenSaved);
    if(id==='youtube')return renderArticleList(id,videos,p.navVisibility.youtube?'Nessun video disponibile.':'YouTube è nascosto nelle opzioni.',p.navVisibility.youtube?()=>p.onOpenFeed('youtube'):undefined);
    if(id==='telegram')return renderArticleList(id,telegram,p.navVisibility.telegram?'Nessun messaggio disponibile.':'Telegram è nascosto nelle opzioni.',p.navVisibility.telegram?()=>p.onOpenFeed('telegram'):undefined);
    if(id==='topics')return renderArticleList(id,topics,p.highlightTags.length?'Nessuna notizia per i tuoi argomenti.':'Aggiungi i tag che segui nelle opzioni.');
    if(id==='shortcuts')return <section className="space-y-1"><SectionHeading label="Fonti preferite" half={half} onOpen={()=>p.onOpenSources('rss')}/>{enabledRss.length?<div className={half?'grid gap-1.5':'flex flex-wrap gap-2'}>{enabledRss.slice(0,prefs.limits.shortcuts).map(feed=><button type="button" key={feed.id} onClick={()=>p.onSelectSourceShortcut(feed.id)} className={`min-h-[42px] min-w-0 max-w-full truncate px-3 rounded-xl text-sm text-left ${CARD}`}>{feed.name}</button>)}</div>:<Empty>Nessuna fonte disponibile.</Empty>}</section>;
    if(id==='amazon')return <section className="space-y-1"><SectionHeading label="Offerte Amazon" half={half} onOpen={p.navVisibility.amazon?()=>p.onOpenSources('amazon'):undefined}/>{drops.length?<div className={DIVIDED}>{drops.slice(0,prefs.limits.amazon).map(({product,currentPrice,discountPercent})=><button type="button" key={product.id} onClick={()=>p.onOpenAmazonProduct(product.id)} className={`w-full min-h-[48px] text-left flex gap-2 items-center ${compact||half?'p-2.5':'p-3'}`}>{!half&&!compact&&<span className="shrink-0 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 p-2"><Tag className="w-4 h-4"/></span>}<span className="flex-1 min-w-0"><span className={`block font-semibold break-words line-clamp-2 ${half?'text-xs':'text-sm'}`}>{product.title}</span><span className="block text-xs mt-1 text-emerald-700 dark:text-emerald-300 font-semibold">{formatAmazonPrice(currentPrice,product.currency)}{discountPercent?' · −'+discountPercent+'%':''}</span></span>{!half&&<ChevronRight className="w-4 h-4 shrink-0"/>}</button>)}</div>:<Empty>{p.navVisibility.amazon?'Nessun prezzo in calo.':'Amazon è nascosto nelle opzioni.'}</Empty>}</section>;
    return null;
  };
  const headBtn='w-11 h-11 rounded-xl flex items-center justify-center text-pal-royal dark:text-pal-amethyst hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06]';
  return <div className="space-y-4 pb-2">
    <header className="flex justify-between items-center gap-2"><div className="flex items-center gap-1.5 min-w-0"><AppIcon width={38} height={38} className="w-[38px] h-[38px]"/><h1 className="font-editorial text-[34px] sm:text-[38px] font-bold tracking-tight truncate">Oggi</h1></div><div className="flex items-center gap-0.5 shrink-0"><button type="button" onClick={p.onOpenSearch} aria-label="Cerca in FeedMiao" className={headBtn}><Search className="w-5 h-5"/></button><button type="button" onClick={p.onOpenReadingStats} aria-label="Statistiche di lettura" className={headBtn}><BarChart3 className="w-5 h-5"/></button><button type="button" onClick={p.onOpenSettings} aria-label="Impostazioni" className={headBtn}><Settings className="w-5 h-5"/></button></div></header>
    <div className="-mt-2 flex items-center justify-between gap-2"><p className="text-sm text-pal-muted dark:text-pal-lilac">{formatItalianDateHeader(now)}</p><button type="button" onClick={p.onCustomize} aria-label="Personalizza Oggi" className={`min-h-[44px] flex items-center gap-1.5 px-2 text-xs font-medium text-pal-muted dark:text-pal-lilac`}><SlidersHorizontal className="w-4 h-4"/> Personalizza</button></div>
    {health.failing.length>0&&<div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-3 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200"><AlertTriangle className="w-4 h-4 shrink-0"/><button type="button" onClick={()=>p.onOpenSources('rss')} className="flex-1 text-left font-medium">{health.failing.length===1?'1 fonte non risponde':`${health.failing.length} fonti non rispondono`}</button><button type="button" onClick={p.onRetryFeeds} className="min-h-[36px] px-2 font-semibold">Riprova</button></div>}
    <div className="grid grid-cols-2 gap-3 items-stretch">
      {prefs.sectionOrder.filter(id=>v[id]).map(id=><div key={id} data-module={id} className={`min-w-0 ${prefs.sizes[id]==='half'?'col-span-1':'col-span-2'}`} style={{contentVisibility:'auto',containIntrinsicSize:'auto 180px'}}>{renderSection(id)}</div>)}
    </div>
    {!prefs.sectionOrder.some(id=>v[id])&&<Empty>Nessun modulo visibile. Personalizza Oggi per aggiungerne uno.</Empty>}
    <button type="button" onClick={p.onCustomize} className="mx-auto min-h-[44px] flex items-center gap-2 px-4 rounded-xl text-sm font-medium text-pal-muted dark:text-pal-lilac"><SlidersHorizontal className="w-4 h-4"/> Personalizza Oggi</button>
  </div>;
}
