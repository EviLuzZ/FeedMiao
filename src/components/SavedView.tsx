import { useMemo, useState } from 'react';
import { Bookmark, FolderPlus, Plus, MoreHorizontal, ImageOff, Search, Check, ChevronDown } from 'lucide-react';
import type { AnnotationsMap } from '../lib/articleAnnotations';
import { useImageLoadingPolicy } from '../lib/performancePrefs';
import {
  formatRelativeTimeIt,
  type Article,
} from '../types/feed';
import {SourceFavicon} from './ArticleImage';
import { ArticleCover } from './ArticleCover';
import { WindowedGrid } from './WindowedGrid';
import {SectionPicker,sectionIconClass} from './SectionControls';
import {useFeedDensity} from '../lib/settingsPrefs';
import { MainSectionHeader } from './MainSectionHeader';

interface SavedViewProps {
  savedArticles: readonly Article[];
  annotations: AnnotationsMap;
  collections: readonly string[];
  selectedCollection: string;
  onSelectCollection: (col: string) => void;
  onCreateCollection: (name: string) => void;
  onOpenArticle: (article: Article) => void;
  onImageResolved?:(key:string,url:string)=>void;
  onToggleSave: (article: Article) => void;
  onArticleActions?:(article:Article)=>void;
  onOpenSearch?:()=>void;readKeySet?:ReadonlySet<string>;onToggleRead?:(article:Article)=>void;
}

export function SavedView({
  savedArticles,
  annotations,
  collections,
  selectedCollection,
  onSelectCollection,
  onCreateCollection,
  onOpenArticle,onImageResolved,
  onToggleSave,onArticleActions,onOpenSearch,readKeySet,onToggleRead,
}: SavedViewProps) {
  const density=useFeedDensity();const isLarge=density==='large',isCompact=density==='compact';
  const [sort,setSort]=useState<'recent'|'old'>('recent');
  const {autoLoad}=useImageLoadingPolicy();
  const [newCollectionName, setNewCollectionName] = useState('');
  const [addingCollection, setAddingCollection] = useState(false);

  const visibleArticles = useMemo(() => {
    const filtered=selectedCollection==='Tutte'?savedArticles:savedArticles.filter(a=>annotations[a.articleKey]?.collection===selectedCollection);
    return [...filtered].sort((a,b)=>{const delta=(Date.parse(b.publishedAt)||0)-(Date.parse(a.publishedAt)||0);return sort==='recent'?delta:-delta;});
  }, [savedArticles, annotations, selectedCollection,sort]);

  const handleSubmitCollection = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCollectionName.trim();
    if (!trimmed) return;
    onCreateCollection(trimmed);
    setNewCollectionName('');
    setAddingCollection(false);
  };

  return (
    <div className="space-y-2.5 pb-2 max-w-3xl mx-auto">
      <MainSectionHeader title="Salvati" actions={<>
        {onOpenSearch&&<button type="button" aria-label="Cerca in FeedMiao" className={sectionIconClass} onClick={onOpenSearch}><Search className="w-5 h-5"/></button>}
        <button type="button" aria-label="Crea raccolta" title="Crea raccolta" className={sectionIconClass} onClick={()=>setAddingCollection(v=>!v)}><FolderPlus className="w-5 h-5"/></button>
      </>}/>
      <div className="flex gap-2"><SectionPicker title="Raccolte" label={selectedCollection} selected={selectedCollection==='Tutte'?'all':'collection:'+selectedCollection} allLabel="Tutte" groups={[{label:'Raccolte',items:collections.map(c=>({id:'collection:'+c,label:c}))}]} onChange={id=>onSelectCollection(id==='all'?'Tutte':id.slice(11))}/></div>
      <div className="flex items-center justify-between text-xs gap-2"><span className="text-pal-muted dark:text-pal-lilac">{visibleArticles.length} {visibleArticles.length===1?'articolo':'articoli'}</span><button type="button" className="min-h-8 flex items-center gap-1 font-semibold text-pal-royal dark:text-pal-amethyst" onClick={()=>setSort(v=>v==='recent'?'old':'recent')}>{sort==='recent'?'Più recenti':'Più vecchi'} <ChevronDown className="w-4 h-4"/></button></div>

      {addingCollection && (
        <form
          onSubmit={handleSubmitCollection}
          className="rounded-2xl bg-white dark:bg-[#1F1926] border border-black/[0.08] dark:border-white/[0.1] p-3 flex items-center gap-2"
        >
          <input
            type="text"
            value={newCollectionName}
            onChange={(e) => setNewCollectionName(e.target.value)}
            placeholder="Nome nuova raccolta (es. Viaggi, Tech…)"
            maxLength={32}
            className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#F6F5F9] dark:bg-[#120D18] text-sm text-pal-deep dark:text-white placeholder:text-pal-muted focus:outline-none focus:ring-2 focus:ring-pal-amethyst"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 min-h-[40px] px-4 rounded-xl bg-pal-royal dark:bg-[#D2B2F8] text-white dark:text-[#1A1026] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Crea</span>
          </button>
        </form>
      )}

      {visibleArticles.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#1F1926] border border-black/[0.06] dark:border-white/[0.06] p-8 text-center">
          <Bookmark className="w-7 h-7 mx-auto text-pal-muted dark:text-[#A89FBB]" />
          <p className="mt-3 font-editorial text-lg font-semibold text-pal-deep dark:text-white">
            {selectedCollection === 'Tutte'
              ? 'Nessun articolo salvato'
              : `Nessun articolo nella raccolta «${selectedCollection}»`}
          </p>
          <p className="mt-1 text-sm text-pal-muted dark:text-[#B9B0C7]">
            Tocca l’icona segnalibro su qualsiasi notizia per leggerla quando vuoi.
          </p>
        </div>
      ) : (
        <WindowedGrid items={visibleArticles} itemKey={a=>a.articleKey} gridClassName="grid grid-cols-1 lg:grid-cols-2 gap-2.5" estimatedRowHeight={116} renderItem={art=>{
            const colName = annotations[art.articleKey]?.collection;
            return (
              <article key={art.articleKey} className={(isCompact?"rounded-2xl p-2 sm:p-2.5":isLarge?"rounded-3xl p-3 sm:p-3.5":"rounded-2xl p-2.5 sm:p-3")+" bg-white dark:bg-pal-dark-card border border-black/[0.06] dark:border-white/[0.06]"}>
                <div className="flex items-center gap-1 min-w-0 mb-0.5">
                  <span className="w-7 h-7 rounded-lg shrink-0 bg-pal-lilac/40 dark:bg-pal-dark-bg flex items-center justify-center"><SourceFavicon src={art.faviconUrl} name={art.sourceName} size="md"/></span>
                  <div className="min-w-0 flex-1"><p className="text-xs font-semibold truncate">{art.sourceName}</p><p className="text-[10px] leading-tight text-pal-muted dark:text-pal-lilac truncate">{[art.category,formatRelativeTimeIt(art.publishedAt),colName].filter(Boolean).join(' · ')}</p></div>
                  <div className="flex items-center shrink-0 -mr-1">{onToggleRead&&<button type="button" aria-label={readKeySet?.has(art.articleKey)?'Segna come non letto':'Segna come letto'} aria-pressed={!!readKeySet?.has(art.articleKey)} onClick={()=>onToggleRead(art)} className={sectionIconClass}><Check className="w-4 h-4"/></button>}
                  <button type="button" aria-label="Rimuovi dai salvati" aria-pressed="true" onClick={()=>onToggleSave(art)} className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-pal-royal dark:text-pal-amethyst"><Bookmark className="w-[18px] h-[18px] fill-current"/></button>
                  {onArticleActions&&<button type="button" aria-label="Altre azioni articolo" onClick={()=>onArticleActions(art)} className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-pal-muted dark:text-pal-lilac"><MoreHorizontal className="w-[18px] h-[18px]"/></button>}</div>
                </div>
                <div className={isLarge?'flex flex-col gap-2':'flex items-center gap-2.5'}>
                  <button type="button" onClick={()=>onOpenArticle(art)} className="min-w-0 flex-1 text-left group"><h2 className={(isCompact?'text-[14px] line-clamp-2':isLarge?'text-[18px] line-clamp-3':'text-[15px] line-clamp-3')+' font-semibold leading-snug break-words text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-amethyst'}>{art.title}</h2></button>
                  <ArticleCover key={art.link} src={art.imageUrl} link={art.link} title={art.title} autoLoad={autoLoad} allowDiscovery={!art.articleKey.startsWith('yt:')&&!art.feedId.startsWith('telegram:')&&!art.feedId.startsWith('tg_')} onOpen={()=>onOpenArticle(art)} onResolved={url=>onImageResolved?.(art.articleKey,url)} className={'shrink-0 overflow-hidden '+(isLarge?'order-first w-full h-[184px] sm:h-[204px] rounded-2xl':isCompact?'w-[58px] h-[48px] rounded-lg':'w-[76px] sm:w-[96px] h-[60px] sm:h-[76px] rounded-xl')} fallback={<ImageOff className="w-6 h-6 text-pal-muted dark:text-pal-lilac"/>}/>
                </div>
              </article>
            );
          }} />
      )}
    </div>
  );
}
