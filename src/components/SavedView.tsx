import { useMemo, useState } from 'react';
import { Bookmark, FolderPlus, ImageDown, Plus, Trash2 } from 'lucide-react';
import type { AnnotationsMap } from '../lib/articleAnnotations';
import { useImageLoadingPolicy } from '../lib/performancePrefs';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
} from '../types/feed';
import { AppIcon } from './FeedMiaoLogo';

function SavedThumb({ src, alt }: { src: string; alt: string }) {
  const { autoLoad } = useImageLoadingPolicy();
  const [broken, setBroken] = useState(false);
  const [manualLoad, setManualLoad] = useState(false);

  if (!src || broken) {
    return (
      <div className="w-[96px] h-[72px] rounded-2xl shrink-0 flex items-center justify-center bg-gradient-to-br from-[#EDE6F8] to-[#DDD2F2] dark:from-[#2C2338] dark:to-[#1E1728]">
        <Bookmark className="w-5 h-5 text-pal-royal dark:text-[#D2B2F8]" />
      </div>
    );
  }

  if (!autoLoad && !manualLoad) {
    return (
      <span
        role="button"
        tabIndex={0}
        aria-label={`Carica immagine: ${alt}`}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setManualLoad(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
            e.preventDefault();
            setManualLoad(true);
          }
        }}
        className="w-[96px] h-[72px] rounded-2xl shrink-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#EDE6F8] to-[#DDD2F2] dark:from-[#2C2338] dark:to-[#1E1728] text-pal-royal dark:text-[#D2B2F8] cursor-pointer select-none"
      >
        <ImageDown className="w-4 h-4" aria-hidden="true" />
        <span className="text-[10.5px] font-semibold">Carica</span>
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className="w-[96px] h-[72px] rounded-2xl object-cover shrink-0 bg-black/[0.04] dark:bg-white/[0.05]"
    />
  );
}

interface SavedViewProps {
  savedArticles: readonly Article[];
  annotations: AnnotationsMap;
  collections: readonly string[];
  selectedCollection: string;
  onSelectCollection: (col: string) => void;
  onCreateCollection: (name: string) => void;
  onOpenArticle: (article: Article) => void;
  onToggleSave: (article: Article) => void;
}

export function SavedView({
  savedArticles,
  annotations,
  collections,
  selectedCollection,
  onSelectCollection,
  onCreateCollection,
  onOpenArticle,
  onToggleSave,
}: SavedViewProps) {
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
    <div className="space-y-4 pb-2">
      <header className="flex items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3.5 min-w-0">
          <AppIcon
            width={46}
            height={46}
            className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl shadow-xs shrink-0 select-none"
          />
          <div className="min-w-0">
            <h1 className="font-editorial text-[32px] sm:text-[36px] font-bold leading-none tracking-tight text-pal-deep dark:text-white truncate">
              Salvati
            </h1>
            <p className="mt-1 text-[13px] text-pal-muted dark:text-[#C5BCCF] tabular-nums">
              {savedArticles.length}{' '}
              {savedArticles.length === 1 ? 'articolo salvato' : 'articoli salvati'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAddingCollection((prev) => !prev)}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-2xl bg-white dark:bg-[#1F1926] border border-black/[0.08] dark:border-white/[0.1] text-[12.5px] font-semibold text-pal-deep dark:text-[#ECE6F6] hover:border-pal-amethyst/45 transition-colors whitespace-nowrap shrink-0"
        >
          <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Raccolta</span>
        </button>
      </header>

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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {visibleArticles.map((art) => {
            const safeImg = art.imageUrl && isSafeHttpUrl(art.imageUrl) ? art.imageUrl : '';
            const colName = annotations[art.articleKey]?.collection;
            return (
              <article
                key={art.articleKey}
                className="rounded-3xl bg-white dark:bg-[#1F1926] border border-black/[0.06] dark:border-white/[0.06] p-3.5 sm:p-4 flex items-start gap-3.5"
              >
                <button
                  type="button"
                  onClick={() => onOpenArticle(art)}
                  className="flex items-start gap-3.5 min-w-0 flex-1 text-left group"
                >
                  <SavedThumb src={safeImg} alt={art.title} />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[15.5px] font-semibold leading-snug text-pal-deep dark:text-white line-clamp-2 group-hover:text-pal-royal dark:group-hover:text-[#D2B2F8] transition-colors">
                      {art.title}
                    </h2>
                    <p className="mt-1.5 text-[12px] text-pal-muted dark:text-[#B9B0C7] truncate">
                      {art.sourceName} · {formatRelativeTimeIt(art.publishedAt)}
                      {colName ? ` · ${colName}` : ''}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSave(art)}
                  aria-label="Rimuovi dai salvati"
                  className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl text-pal-muted hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
