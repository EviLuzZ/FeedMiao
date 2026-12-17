import { useEffect } from 'react';
import { ExternalLink, X } from 'lucide-react';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
} from '../types/feed';
import { ArticleImage, SourceFavicon } from './ArticleImage';

interface ReaderDrawerProps {
  article: Article | null;
  onClose: () => void;
}

export function ReaderDrawer({ article, onClose }: ReaderDrawerProps) {
  useEffect(() => {
    if (!article) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [article, onClose]);

  if (!article) return null;

  const safeHref = isSafeHttpUrl(article.link) ? article.link : '#';
  const relTime = formatRelativeTimeIt(article.publishedAt);
  const fullDate = article.publishedAt
    ? new Intl.DateTimeFormat('it-IT', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(article.publishedAt))
    : relTime;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-article-title"
    >
      <div
        className="w-full max-w-xl h-full overflow-y-auto bg-white dark:bg-[#14171C] border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 bg-white/95 dark:bg-[#14171C]/95 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-sm font-medium text-zinc-700 dark:text-zinc-200 min-w-0">
            <SourceFavicon
              src={article.faviconUrl}
              name={article.sourceName}
              size="md"
            />
            <span className="truncate">{article.sourceName}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi anteprima"
            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <article className="px-6 sm:px-8 py-7 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span>{article.category}</span>
            <span aria-hidden="true">·</span>
            <span>{fullDate}</span>
            {article.author && (
              <>
                <span aria-hidden="true">·</span>
                <span>{article.author}</span>
              </>
            )}
          </div>

          <h1
            id="reader-article-title"
            className="mt-3 font-editorial text-2xl sm:text-[1.75rem] font-semibold leading-tight text-zinc-900 dark:text-zinc-50"
          >
            {article.title}
          </h1>

          <div className="mt-5 aspect-[16/9] w-full overflow-hidden rounded-2xl bg-zinc-100 dark:bg-zinc-900">
            <ArticleImage
              src={article.imageUrl}
              alt={article.title}
              category={article.category}
              sourceName={article.sourceName}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="mt-6 max-w-prose space-y-4 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
            {article.paragraphs.length > 0 ? (
              article.paragraphs.slice(0, 6).map((para, idx) => (
                <p key={`${article.articleKey}_p_${idx}`}>{para}</p>
              ))
            ) : (
              <p>
                {article.excerpt ||
                  'Questo feed RSS mostra solo il titolo. Apri il sito originale per leggere l’articolo completo.'}
              </p>
            )}
          </div>

          <div className="mt-8 pt-5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              Anteprima RSS · {article.sourceName}
            </span>
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium whitespace-nowrap transition-colors"
            >
              <span>Leggi sul sito</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </article>
      </div>
    </div>
  );
}
