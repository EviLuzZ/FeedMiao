import { useEffect, useRef } from 'react';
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
  onReadingComplete?: (article: Article, durationSec: number) => void;
  onExternalRead?: (article: Article) => void;
}

const FULL_DATE_FORMATTER = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function ReaderDrawer({
  article,
  onClose,
  onReadingComplete,
  onExternalRead,
}: ReaderDrawerProps) {
  const onCompleteRef = useRef(onReadingComplete);
  onCompleteRef.current = onReadingComplete;

  useEffect(() => {
    if (!article) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [article, onClose]);

  // Measure active foreground reading duration while drawer is open
  useEffect(() => {
    if (!article) return;

    let accumulatedMs = 0;
    let activeSinceMs: number | null =
      document.visibilityState === 'visible' ? Date.now() : null;

    const flushVisibleTime = () => {
      if (activeSinceMs !== null) {
        accumulatedMs += Math.max(0, Date.now() - activeSinceMs);
        activeSinceMs = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushVisibleTime();
      } else if (activeSinceMs === null) {
        activeSinceMs = Date.now();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      flushVisibleTime();
      const totalSec = Math.round(accumulatedMs / 1000);
      if (totalSec > 0) {
        onCompleteRef.current?.(article, totalSec);
      }
    };
  }, [article]);

  if (!article) return null;

  const safeHref = isSafeHttpUrl(article.link) ? article.link : '';
  const relTime = formatRelativeTimeIt(article.publishedAt);
  const parsedDate = article.publishedAt ? new Date(article.publishedAt) : null;
  const fullDate =
    parsedDate && !Number.isNaN(parsedDate.getTime())
      ? FULL_DATE_FORMATTER.format(parsedDate)
      : relTime;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-pal-dark-bg/60 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-article-title"
    >
      <div
        className="w-full max-w-xl h-full overflow-y-auto bg-pal-mist dark:bg-pal-dark-card border-l border-pal-lilac/70 dark:border-pal-amethyst/25 shadow-2xl flex flex-col safe-pb"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-pal-mist dark:bg-pal-dark-card safe-pt shrink-0" aria-hidden="true">
          <div className="h-1.5 w-full pastel-ribbon" />
        </div>

        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 bg-pal-mist/95 dark:bg-pal-dark-card/95 backdrop-blur-md border-b border-pal-lilac/60 dark:border-pal-amethyst/20">
          <div className="flex items-center gap-2 text-sm font-semibold text-pal-deep dark:text-pal-mist min-w-0">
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
            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <article className="px-6 sm:px-8 py-7 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-pal-muted dark:text-pal-lilac">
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
            className="mt-3 font-editorial text-2xl sm:text-[1.75rem] font-semibold leading-tight text-pal-deep dark:text-pal-mist"
          >
            {article.title}
          </h1>

          <div className="mt-5 aspect-[16/9] w-full overflow-hidden rounded-2xl bg-pal-lilac/30 dark:bg-pal-deep">
            <ArticleImage
              src={article.imageUrl}
              alt={article.title}
              category={article.category}
              sourceName={article.sourceName}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="mt-6 max-w-prose space-y-4 text-[15px] leading-relaxed text-pal-body dark:text-pal-dark-body">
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

          <div className="mt-8 pt-5 border-t border-pal-lilac/60 dark:border-pal-amethyst/20 flex items-center justify-between gap-4">
            <span className="text-xs text-pal-muted dark:text-pal-lilac">
              Anteprima RSS · {article.sourceName}
            </span>
            {safeHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onExternalRead?.(article)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-sm font-semibold whitespace-nowrap transition-colors"
              >
                <span>Leggi sul sito</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
