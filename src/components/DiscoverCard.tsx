import { memo, useEffect, useRef, useState } from 'react';
import { Bookmark, Check, ExternalLink, ListCollapse, Share2, Tag } from 'lucide-react';
import { shareArticle } from '../lib/clientRss';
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
  variant?: 'lead' | 'compact';
  paletteIndex: number;
  minimal?: boolean;
  matchedTags?: string[];
  saved?: boolean;
  onToggleSave?: (article: Article) => void;
  onSummarize?: (article: Article) => void;
  onOpen: (article: Article) => void;
  onFilterSource?: (feedId: string) => void;
  onExternalRead?: (article: Article) => void;
}

export const DiscoverCard = memo(function DiscoverCard({
  article,
  variant = 'lead',
  paletteIndex,
  minimal = false,
  matchedTags,
  saved = false,
  onToggleSave,
  onSummarize,
  onOpen,
  onFilterSource,
  onExternalRead,
}: DiscoverCardProps) {
  const articleTime = formatArticleTimeIt(article.publishedAt);
  const relTime = formatRelativeTimeIt(article.publishedAt);
  const safeHref = isSafeHttpUrl(article.link) ? article.link : '';
  const swatch = getSwatchByIndex(paletteIndex);
  const isLead = variant === 'lead';
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const handleShare = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!safeHref) return;
    const outcome = await shareArticle(article.title, safeHref);
    if (outcome === 'copied') {
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 1800);
    }
  };

  if (minimal && !isLead) {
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
        className="group cursor-pointer py-4 border-b border-pal-lilac/70 dark:border-white/[0.08] md:border-0 md:py-0 md:h-full md:flex md:flex-col md:rounded-2xl md:bg-white md:dark:bg-pal-dark-card md:overflow-hidden md:ring-1 md:ring-pal-lilac/60 md:dark:ring-white/[0.07] transition-all duration-150 md:hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
      >
        <div className="flex items-start justify-between gap-4 md:flex-col md:h-full md:gap-0">
          {/* Mobile image goes right, desktop image goes top */}
          <div className="order-2 md:order-1 w-24 h-24 sm:w-28 sm:h-28 md:w-full md:h-auto md:aspect-[16/10] shrink-0 overflow-hidden rounded-xl md:rounded-none bg-pal-lilac/30 dark:bg-white/[0.04]">
            <ArticleImage
              src={article.imageUrl}
              alt={article.title}
              category={article.category}
              sourceName={article.sourceName}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </div>

          <div className="order-1 md:order-2 flex-1 min-w-0 flex flex-col justify-between gap-2 md:p-5 md:w-full">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] text-pal-muted dark:text-pal-dark-body/70 min-w-0">
                {onFilterSource ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onFilterSource(article.feedId);
                    }}
                    className="inline-flex items-center gap-1.5 font-semibold text-pal-deep dark:text-pal-mist hover:text-pal-royal dark:hover:text-pal-amethyst truncate"
                    title={`Filtra notizie di ${article.sourceName}`}
                  >
                    <SourceFavicon src={article.faviconUrl} name={article.sourceName} />
                    <span className="truncate">{article.sourceName}</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-pal-deep dark:text-pal-mist truncate">
                    <SourceFavicon src={article.faviconUrl} name={article.sourceName} />
                    <span className="truncate">{article.sourceName}</span>
                  </span>
                )}
                {articleTime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      title={relTime}
                      className="shrink-0 font-mono tabular-nums"
                    >
                      {articleTime}
                    </span>
                  </>
                )}
              </div>

              <h2 className="font-editorial text-[17px] md:text-[1.1rem] font-semibold leading-[1.3] text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-amethyst transition-colors line-clamp-3">
                {article.title}
              </h2>
              {matchedTags && matchedTags.length > 0 && (
                <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                  {matchedTags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] font-medium text-pal-royal dark:text-pal-amethyst"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {(onSummarize || onToggleSave || safeHref) && (
              <div className="flex items-center justify-between gap-2 pt-0.5 md:pt-2 md:mt-auto">
                <span className="text-[11px] text-pal-subtle dark:text-pal-dark-body/55 truncate">
                  {article.category}
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  {onSummarize && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSummarize(article);
                      }}
                      aria-label={`Punti chiave di "${article.title}"`}
                      title="Punti chiave"
                      className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-dark-body/70 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06] transition-colors"
                    >
                      <ListCollapse className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onToggleSave && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSave(article);
                      }}
                      aria-pressed={saved}
                      aria-label={
                        saved
                          ? `Rimuovi "${article.title}" dagli articoli salvati`
                          : `Salva "${article.title}"`
                      }
                      title={saved ? 'Rimuovi dai salvati' : 'Salva articolo'}
                      className={`inline-flex items-center justify-center h-8 w-8 rounded-lg transition-colors ${
                        saved
                          ? 'text-pal-royal dark:text-pal-amethyst'
                          : 'text-pal-muted dark:text-pal-dark-body/70 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${saved ? 'fill-current' : ''}`}
                      />
                    </button>
                  )}
                  {safeHref && (
                    <>
                      <button
                        type="button"
                        onClick={handleShare}
                        aria-label={
                          copied
                            ? 'Link copiato negli appunti'
                            : `Condividi "${article.title}"`
                        }
                        title={copied ? 'Link copiato' : 'Condividi articolo'}
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-dark-body/70 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06] transition-colors"
                      >
                        {copied ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Share2 className="w-3.5 h-3.5" />
                        )}
                      </button>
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
                        className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-dark-body/70 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06] transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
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
      className={`group cursor-pointer overflow-hidden rounded-2xl transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-lilac ${
        isLead
          ? 'md:col-span-2 xl:col-span-3 md:grid md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] md:items-stretch'
          : 'md:h-full md:flex md:flex-col'
      } ${
        minimal
          ? 'bg-white dark:bg-pal-dark-card ring-1 ring-pal-lilac/65 dark:ring-white/[0.07]'
          : `border ${swatch.cardClass}`
      }`}
    >
      <div
        className={`relative w-full overflow-hidden bg-pal-mist dark:bg-pal-deep ${
          isLead
            ? 'aspect-[16/9] md:aspect-auto md:h-full md:min-h-[270px] lg:min-h-[320px]'
            : 'aspect-[16/9] md:aspect-[16/10] shrink-0'
        }`}
      >
        <ArticleImage
          src={article.imageUrl}
          alt={article.title}
          category={article.category}
          sourceName={article.sourceName}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
      </div>

      <div
        className={
          isLead
            ? 'p-4 sm:p-5 md:p-7 lg:p-8 md:flex md:flex-col md:justify-between'
            : 'p-4 sm:p-5 md:flex-1 md:flex md:flex-col'
        }
      >
        <div
          className={`flex items-center justify-between gap-3 ${
            isLead ? 'md:order-1' : ''
          }`}
        >
          <div className="flex items-center gap-2 text-xs text-pal-muted dark:text-pal-lilac min-w-0">
            {onFilterSource ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFilterSource(article.feedId);
                }}
                className="inline-flex items-center gap-1.5 font-semibold text-pal-deep dark:text-pal-mist hover:text-pal-royal dark:hover:text-white hover:underline truncate"
                title={`Filtra notizie di ${article.sourceName}`}
              >
                <SourceFavicon src={article.faviconUrl} name={article.sourceName} />
                <span className="truncate">{article.sourceName}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-pal-deep dark:text-pal-mist truncate">
                <SourceFavicon src={article.faviconUrl} name={article.sourceName} />
                <span className="truncate">{article.sourceName}</span>
              </span>
            )}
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

          {(onSummarize || onToggleSave || safeHref) && (
            <div className="flex items-center gap-0.5 shrink-0">
              {onSummarize && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSummarize(article);
                  }}
                  aria-label={`Punti chiave di "${article.title}"`}
                  title="Punti chiave"
                  className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-xl transition-colors shrink-0 ${
                    minimal
                      ? 'text-pal-muted dark:text-pal-dark-body/75 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06]'
                      : 'text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20'
                  }`}
                >
                  <ListCollapse className="w-4 h-4" />
                </button>
              )}
              {onToggleSave && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSave(article);
                  }}
                  aria-pressed={saved}
                  aria-label={
                    saved
                      ? `Rimuovi "${article.title}" dagli articoli salvati`
                      : `Salva "${article.title}"`
                  }
                  title={saved ? 'Rimuovi dai salvati' : 'Salva articolo'}
                  className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-xl transition-colors shrink-0 ${
                    saved
                      ? minimal
                        ? 'text-pal-royal dark:text-pal-amethyst'
                        : 'text-pal-deep dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-amethyst/25 hover:bg-pal-lilac/55 dark:hover:bg-pal-amethyst/35'
                      : minimal
                        ? 'text-pal-muted dark:text-pal-dark-body/75 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06]'
                        : 'text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20'
                  }`}
                >
                  <Bookmark
                    className={`w-4 h-4 ${saved ? 'fill-current' : ''}`}
                  />
                </button>
              )}
              {safeHref && (
                <>
                  <button
                    type="button"
                    onClick={handleShare}
                    aria-label={
                      copied
                        ? 'Link copiato negli appunti'
                        : `Condividi "${article.title}"`
                    }
                    title={copied ? 'Link copiato' : 'Condividi articolo'}
                    className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-xl transition-colors shrink-0 ${
                      minimal
                        ? 'text-pal-muted dark:text-pal-dark-body/75 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06]'
                        : 'text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20'
                    }`}
                  >
                    {copied ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Share2 className="w-4 h-4" />
                    )}
                  </button>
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
                    className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-xl transition-colors shrink-0 ${
                      minimal
                        ? 'text-pal-muted dark:text-pal-dark-body/75 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06]'
                        : 'text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20'
                    }`}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </>
              )}
            </div>
          )}
        </div>

        <h2
          className={`mt-2 font-editorial font-semibold leading-snug tracking-tight text-pal-deep dark:text-pal-mist transition-colors ${
            minimal
              ? 'group-hover:text-pal-royal dark:group-hover:text-pal-amethyst'
              : 'group-hover:text-pal-royal dark:group-hover:text-pal-lilac'
          } ${
            isLead
              ? 'text-xl sm:text-2xl md:mt-0 md:my-auto md:py-5 md:text-[1.85rem] lg:text-[2.1rem] md:leading-[1.18] line-clamp-3 md:line-clamp-4'
              : 'text-[18px] sm:text-xl md:text-[1.08rem] lg:text-[1.15rem] line-clamp-3'
          }`}
        >
          {article.title}
        </h2>

        {matchedTags && matchedTags.length > 0 && (
          <div className={`mt-2 flex flex-wrap ${minimal ? 'gap-x-2.5 gap-y-1' : 'gap-1.5'}`}>
            {matchedTags.map((tag) =>
              minimal ? (
                <span
                  key={tag}
                  className="text-[11px] font-medium text-pal-royal dark:text-pal-amethyst"
                >
                  #{tag}
                </span>
              ) : (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-pal-royal/12 dark:bg-pal-amethyst/25 text-[11px] font-semibold text-pal-royal dark:text-pal-mist"
                >
                  <Tag className="w-2.5 h-2.5" />
                  <span>{tag}</span>
                </span>
              )
            )}
          </div>
        )}
      </div>
    </article>
  );
});
