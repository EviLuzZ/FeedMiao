import { useMemo, useState } from 'react';
import { Bookmark, FolderPlus, Plus, MoreHorizontal, ImageOff } from 'lucide-react';
import type { AnnotationsMap } from '../lib/articleAnnotations';
import { useImageLoadingPolicy } from '../lib/performancePrefs';
import {
  formatRelativeTimeIt,
  type Article,
} from '../types/feed';
import {SourceFavicon} from './ArticleImage';
import { ArticleCover } from './ArticleCover';
import { WindowedGrid } from './WindowedGrid';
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
}

export function SavedView({
  savedArticles,
  annotations,
  collections,
  selectedCollection,
  onSelectCollection,
  onCreateCollection,
  onOpenArticle,onImageResolved,
  onToggleSave,onArticleActions,
}: SavedViewProps) {
  const {autoLoad}=useImageLoadingPolicy();
  const [newCollectionName, setNewCollectionName] = useState('');
  const [addingCollection, setAddingCollection] = useState(false);

  const visibleArticles = useMemo(() => {
    if (selectedCollection === 'Tutte') return savedArticles;
    return savedArticles.filter(
      (a) => annotations[a.articleKey]?.collection === selectedCollection
    );
  }, [savedArticles, annotations, selectedCollection]);

  const handleSubmitCollection = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCollectionName.trim();
    if (!trimmed) return;
    onCreateCollection(trimmed);
    setNewCollectionName('');
    setAddingCollection(false);
  };

  return (
    <div className="space-y-2 pb-2">
      <MainSectionHeader title="Salvati" actions={
        <button
          type="button"
          onClick={() => setAddingCollection((prev) => !prev)}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-2xl bg-white dark:bg-[#1F1926] border border-black/[0.08] dark:border-white/[0.1] text-[12.5px] font-semibold text-pal-deep dark:text-[#ECE6F6] hover:border-pal-amethyst/45 transition-colors whitespace-nowrap shrink-0"
        >
          <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Raccolta</span>
        </button>
      } />
      <p className="text-[13px] text-pal-muted dark:text-pal-lilac tabular-nums">{savedArticles.length} {savedArticles.length === 1 ? 'articolo salvato' : 'articoli salvati'}</p>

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

      {/* Custom collections filter bar */}
      {collections.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {['Tutte', ...collections].map((col) => {
            const isActive = selectedCollection === col;
            return (
              <button
                key={col}
                type="button"
                onClick={() => onSelectCollection(col)}
                className={`min-h-[38px] px-3.5 rounded-2xl text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-[#E9DDFB] dark:bg-[#D2B2F8] text-[#28124D] dark:text-[#1A1026]'
                    : 'bg-white dark:bg-[#1F1926] border border-black/[0.08] dark:border-white/[0.1] text-pal-deep dark:text-[#ECE6F6]'
                }`}
              >
                {col}
              </button>
            );
          })}
        </div>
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
              <article key={art.articleKey} className="rounded-2xl p-2.5 sm:p-3 bg-white dark:bg-pal-dark-card border border-black/[0.06] dark:border-white/[0.06]">
                <div className="flex items-center gap-1 min-w-0 mb-0.5">
                  <span className="w-7 h-7 rounded-lg shrink-0 bg-pal-lilac/40 dark:bg-pal-dark-bg flex items-center justify-center"><SourceFavicon src={art.faviconUrl} name={art.sourceName} size="md"/></span>
                  <div className="min-w-0 flex-1"><p className="text-xs font-semibold truncate">{art.sourceName}</p><p className="text-[10px] leading-tight text-pal-muted dark:text-pal-lilac truncate">{[art.category,formatRelativeTimeIt(art.publishedAt),colName].filter(Boolean).join(' · ')}</p></div>
                  <button type="button" aria-label="Rimuovi dai salvati" aria-pressed="true" onClick={()=>onToggleSave(art)} className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-pal-royal dark:text-pal-amethyst"><Bookmark className="w-[18px] h-[18px] fill-current"/></button>
                  {onArticleActions&&<button type="button" aria-label="Altre azioni articolo" onClick={()=>onArticleActions(art)} className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-pal-muted dark:text-pal-lilac"><MoreHorizontal className="w-[18px] h-[18px]"/></button>}
                </div>
                <div className="flex items-center gap-2.5">
                  <button type="button" onClick={()=>onOpenArticle(art)} className="min-w-0 flex-1 text-left group"><h2 className="text-[15px] line-clamp-3 font-semibold leading-snug break-words text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-amethyst">{art.title}</h2></button>
                  <ArticleCover key={art.link} src={art.imageUrl} link={art.link} title={art.title} autoLoad={autoLoad} allowDiscovery={!art.articleKey.startsWith('yt:')&&!art.feedId.startsWith('telegram:')&&!art.feedId.startsWith('tg_')} onOpen={()=>onOpenArticle(art)} onResolved={url=>onImageResolved?.(art.articleKey,url)} className="w-[76px] sm:w-[96px] h-[60px] sm:h-[76px] rounded-xl shrink-0 overflow-hidden" fallback={<ImageOff className="w-6 h-6 text-pal-muted dark:text-pal-lilac"/>}/>
                </div>
              </article>
            );
          }} />
      )}
    </div>
  );
}
