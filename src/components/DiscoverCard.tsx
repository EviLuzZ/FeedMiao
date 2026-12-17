import { ExternalLink } from 'lucide-react';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
} from '../types/feed';
import { ArticleImage, SourceFavicon } from './ArticleImage';

interface DiscoverCardProps {
  article: Article;
  variant: 'lead' | 'compact';
  onOpen: (article: Article) => void;
  onFilterSource?: (feedId: string) => void;
}

export function DiscoverCard({
  article,
  variant,
  onOpen,
  onFilterSource,
}: DiscoverCardProps) {
  const relTime = formatRelativeTimeIt(article.publishedAt);
  const safeHref = isSafeHttpUrl(article.link) ? article.link : '#';

  const metadataRow = (
    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onFilterSource?.(article.feedId);
        }}
        className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300 hover:text-blue-700 dark:hover:text-blue-400 transition-colors truncate"
        title={`Filtra notizie di ${article.sourceName}`}
      >
        <SourceFavicon src={article.faviconUrl} name={article.sourceName} />
        <span className="truncate">{article.sourceName}</span>
      </button>
      <span aria-hidden="true">·</span>
      <span className="shrink-0">{article.category}</span>
      <span aria-hidden="true">·</span>
      <span className="shrink-0 font-mono tabular-nums text-[11px]">{relTime}</span>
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
        className="group cursor-pointer overflow-hidden rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800/90 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-900">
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
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              aria-label={`Apri "${article.title}" sul sito originale`}
              title="Apri sul sito originale"
              className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
          <h2 className="mt-2 font-editorial text-2xl sm:text-[1.7rem] font-semibold leading-snug tracking-tight text-zinc-900 dark:text-zinc-50 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
            {article.title}
          </h2>
          {article.excerpt && (
            <p className="mt-2 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400 line-clamp-2 max-w-prose">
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
      className="group cursor-pointer rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200/80 dark:border-zinc-800/90 p-4 sm:p-5 transition-colors duration-150 hover:border-zinc-300 dark:hover:border-zinc-700 focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          {metadataRow}
          <h3 className="mt-1.5 font-editorial text-[17px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors line-clamp-2">
            {article.title}
          </h3>
          {article.excerpt && (
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400 line-clamp-2">
              {article.excerpt}
            </p>
          )}
        </div>
        <div className="relative h-24 w-24 sm:h-24 sm:w-32 shrink-0 overflow-hidden rounded-xl bg-zinc-100 dark:bg-zinc-900">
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
}
