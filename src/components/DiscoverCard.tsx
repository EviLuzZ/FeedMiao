import { memo } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  formatArticleTimeIt,
  formatRelativeTimeIt,
  getSwatchByIndex,
  isSafeHttpUrl,
  type Article,
} from '../types/feed';
import { ArticleImage, SourceFavicon } from './ArticleImage';

interface DiscoverCardProps {
  article: Article;
  variant: 'lead' | 'compact';
  paletteIndex: number;
  onOpen: (article: Article) => void;
  onFilterSource?: (feedId: string) => void;
  onExternalRead?: (article: Article) => void;
}

export const DiscoverCard = memo(function DiscoverCard({
  article,
  variant,
  paletteIndex,
  onOpen,
  onFilterSource,
  onExternalRead,
}: DiscoverCardProps) {
  const articleTime = formatArticleTimeIt(article.publishedAt);
  const relTime = formatRelativeTimeIt(article.publishedAt);
  const safeHref = isSafeHttpUrl(article.link) ? article.link : '';
  const swatch = getSwatchByIndex(paletteIndex);

  const metadataRow = (
    <div className="flex items-center gap-2 text-xs text-pal-muted dark:text-pal-lilac min-w-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onFilterSource?.(article.feedId);
        }}
        className="inline-flex items-center gap-1.5 font-semibold text-pal-deep dark:text-pal-mist hover:text-pal-royal dark:hover:text-white hover:underline truncate"
        title={`Filtra notizie di ${article.sourceName}`}
      >
        <SourceFavicon src={article.faviconUrl} name={article.sourceName} />
        <span className="truncate">{article.sourceName}</span>
      </button>
      <span aria-hidden="true">·</span>
      <span className="shrink-0">{article.category}</span>
      {articleTime && (
        <>
          <span aria-hidden="true">·</span>
          <span
            title={relTime}
            className="shrink-0 font-mono tabular-nums text-[11px]"
          >
            {articleTime}
          </span>
        </>
      )}
    </div>
  );

  if (variant === 'lead') {
    return (
      <article
        onClick={() => onOpen(article)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(article);
          }
        }}
        className={`group cursor-pointer overflow-hidden rounded-2xl border transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${swatch.cardClass}`}
      >
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-pal-mist dark:bg-pal-deep">
          <ArticleImage
            src={article.imageUrl}
            alt={article.title}
            category={article.category}
            sourceName={article.sourceName}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </div>
        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            {metadataRow}
            {safeHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.stopPropagation();
                  onExternalRead?.(article);
                }}
                aria-label={`Apri "${article.title}" sul sito originale`}
                title="Apri sul sito originale"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-xl text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20 transition-colors shrink-0"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
          <h2 className="mt-2 font-editorial text-2xl sm:text-[1.7rem] font-semibold leading-snug tracking-tight text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-lilac transition-colors">
            {article.title}
          </h2>
          {article.excerpt && (
            <p className="mt-2 text-[15px] leading-relaxed text-pal-muted dark:text-pal-lilac/90 line-clamp-2 max-w-prose">
              {article.excerpt}
            </p>
          )}
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={() => onOpen(article)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(article);
        }
      }}
      className={`group cursor-pointer rounded-2xl border p-4 sm:p-5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${swatch.cardClass}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          {metadataRow}
          <h3 className="mt-1.5 font-editorial text-[17px] font-semibold leading-snug text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-lilac transition-colors line-clamp-2">
            {article.title}
          </h3>
          {article.excerpt && (
            <p className="mt-1.5 text-sm leading-relaxed text-pal-muted dark:text-pal-lilac/90 line-clamp-2">
              {article.excerpt}
            </p>
          )}
        </div>
        <div className="relative h-24 w-24 sm:h-24 sm:w-32 shrink-0 overflow-hidden rounded-xl bg-pal-mist dark:bg-pal-deep">
          <ArticleImage
            src={article.imageUrl}
            alt={article.title}
            category={article.category}
            sourceName={article.sourceName}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        </div>
      </div>
    </article>
  );
});
