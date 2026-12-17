import { ExternalLink } from 'lucide-react';
import {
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
}

export function DiscoverCard({
  article,
  variant,
  paletteIndex,
  onOpen,
  onFilterSource,
}: DiscoverCardProps) {
  const relTime = formatRelativeTimeIt(article.publishedAt);
  const safeHref = isSafeHttpUrl(article.link) ? article.link : '#';
  const swatch = getSwatchByIndex(paletteIndex);

  const metadataRow = (
    <div className="flex items-center gap-2 text-xs text-[#59536B] dark:text-[#B9B3CB] min-w-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onFilterSource?.(article.feedId);
        }}
        className="inline-flex items-center gap-1.5 font-semibold text-[#1F1D2B] dark:text-[#F5F3FA] hover:underline truncate"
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
        className={`group cursor-pointer overflow-hidden rounded-2xl border transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[#1F1D2B] dark:focus-visible:outline-[#DBD0FA] ${swatch.cardClass}`}
      >
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-white/60 dark:bg-[#1D1B26]">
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
              className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-xl text-[#4D4761] dark:text-[#C5BFD6] hover:text-[#1F1D2B] dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 transition-colors shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
          <h2 className="mt-2 font-editorial text-2xl sm:text-[1.7rem] font-semibold leading-snug tracking-tight text-[#1F1D2B] dark:text-[#F5F3FA] group-hover:opacity-80 transition-opacity">
            {article.title}
          </h2>
          {article.excerpt && (
            <p className="mt-2 text-[15px] leading-relaxed text-[#464158] dark:text-[#C7C2D6] line-clamp-2 max-w-prose">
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
      className={`group cursor-pointer rounded-2xl border p-4 sm:p-5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#1F1D2B] dark:focus-visible:outline-[#DBD0FA] ${swatch.cardClass}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          {metadataRow}
          <h3 className="mt-1.5 font-editorial text-[17px] font-semibold leading-snug text-[#1F1D2B] dark:text-[#F5F3FA] group-hover:opacity-80 transition-opacity line-clamp-2">
            {article.title}
          </h3>
          {article.excerpt && (
            <p className="mt-1.5 text-sm leading-relaxed text-[#464158] dark:text-[#C7C2D6] line-clamp-2">
              {article.excerpt}
            </p>
          )}
        </div>
        <div className="relative h-24 w-24 sm:h-24 sm:w-32 shrink-0 overflow-hidden rounded-xl bg-white/70 dark:bg-[#1D1B26]">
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
