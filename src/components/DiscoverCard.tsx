import { memo, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCheck,
  CircleDot,
  ExternalLink,
  Layers,
  ListCollapse,
  Share2,
  StickyNote,
  Tag,
} from 'lucide-react';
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
  read?: boolean;
  hasAnnotation?: boolean;
  relatedCount?: number;
  focused?: boolean;
  onToggleSave?: (article: Article) => void;
  onToggleRead?: (article: Article) => void;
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
  read = false,
  hasAnnotation = false,
  relatedCount = 0,
  focused = false,
  onToggleSave,
  onToggleRead,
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
        className={`group cursor-pointer py-4 border-b border-pal-lilac/70 dark:border-white/[0.08] transition-all focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst ${
          focused
            ? 'rounded-xl px-2 -mx-2 ring-2 ring-pal-royal/70 dark:ring-pal-amethyst/80'
            : ''
        } ${read ? 'opacity-72' : ''}`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="order-2 w-24 h-24 sm:w-28 sm:h-28 shrink-0 overflow-hidden rounded-xl bg-pal-lilac/30 dark:bg-white/[0.04]">
            <ArticleImage
              src={article.imageUrl}
              alt={article.title}
              category={article.category}
              sourceName={article.sourceName}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </div>

          <div className="order-1 flex-1 min-w-0 flex flex-col justify-between gap-2">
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

              <h2 className="font-editorial text-[17px] font-semibold leading-[1.3] text-pal-deep dark:text-pal-mist group-hover:text-pal-royal dark:group-hover:text-pal-amethyst transition-colors line-clamp-3">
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

            {(onSummarize || onToggleSave || onToggleRead || safeHref) && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] text-pal-subtle dark:text-pal-dark-body/55 truncate">
                    {article.category}
                  </span>
                  {relatedCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-pal-royal dark:text-pal-amethyst shrink-0">
                      <Layers className="w-3 h-3" />
                      <span>+{relatedCount} {relatedCount === 1 ? 'fonte' : 'fonti'}</span>
                    </span>
                  )}
                  {hasAnnotation && (
                    <span
                      title="Ha appunti o evidenziazioni"
                      className="inline-flex items-center text-pal-royal dark:text-pal-amethyst shrink-0"
                    >
                      <StickyNote className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {onToggleRead && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleRead(article);
                      }}
                      aria-pressed={read}
                      aria-label={
                        read
                          ? `Segna "${article.title}" come non letto`
                          : `Segna "${article.title}" come letto`
                      }
                      title={read ? 'Segna come non letto' : 'Segna come letto'}
                      className={`inline-flex items-center justify-center h-8 w-8 rounded-lg transition-colors ${
                        read
                          ? 'text-pal-royal dark:text-pal-amethyst'
                          : 'text-pal-muted dark:text-pal-dark-body/70 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {read ? (
                        <CheckCheck className="w-3.5 h-3.5" />
                      ) : (
                        <CircleDot className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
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
        minimal
          ? 'bg-white dark:bg-pal-dark-card ring-1 ring-pal-lilac/65 dark:ring-white/[0.07]'
          : `border ${swatch.cardClass}`
      } ${focused ? 'ring-2 ring-pal-royal dark:ring-pal-amethyst border-pal-royal dark:border-pal-amethyst' : ''} ${
        read ? 'opacity-78' : ''
      }`}
    >
      <div className="relative w-full overflow-hidden bg-pal-mist dark:bg-pal-deep aspect-[16/9]">
        <ArticleImage
          src={article.imageUrl}
          alt={article.title}
          category={article.category}
          sourceName={article.sourceName}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
      </div>

      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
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

          {(onSummarize || onToggleSave || onToggleRead || safeHref) && (
            <div className="flex items-center gap-0.5 shrink-0">
              {onToggleRead && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleRead(article);
                  }}
                  aria-pressed={read}
                  aria-label={
                    read
                      ? `Segna "${article.title}" come non letto`
                      : `Segna "${article.title}" come letto`
                  }
                  title={read ? 'Segna come non letto' : 'Segna come letto'}
                  className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-xl transition-colors shrink-0 ${
                    read
                      ? 'text-pal-royal dark:text-pal-amethyst'
                      : minimal
                        ? 'text-pal-muted dark:text-pal-dark-body/75 hover:text-pal-royal dark:hover:text-pal-amethyst hover:bg-pal-lilac/35 dark:hover:bg-white/[0.06]'
                        : 'text-pal-royal dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20'
                  }`}
                >
                  {read ? (
                    <CheckCheck className="w-4 h-4" />
                  ) : (
                    <CircleDot className="w-4 h-4" />
                  )}
                </button>
              )}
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
              ? 'text-xl sm:text-2xl line-clamp-3'
              : 'text-[18px] sm:text-xl line-clamp-3'
          }`}
        >
          {article.title}
        </h2>

        {(relatedCount > 0 || hasAnnotation || (matchedTags && matchedTags.length > 0)) && (
          <div className={`mt-2 flex flex-wrap items-center ${minimal ? 'gap-x-2.5 gap-y-1' : 'gap-1.5'}`}>
            {relatedCount > 0 && (
              <span
                className={
                  minimal
                    ? 'inline-flex items-center gap-1 text-[11px] font-medium text-pal-royal dark:text-pal-amethyst'
                    : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-pal-royal/10 dark:bg-pal-amethyst/22 text-[11px] font-semibold text-pal-royal dark:text-pal-mist'
                }
              >
                <Layers className="w-3 h-3" />
                <span>Anche su altre {relatedCount} {relatedCount === 1 ? 'fonte' : 'fonti'}</span>
              </span>
            )}
            {hasAnnotation && (
              <span
                className={
                  minimal
                    ? 'inline-flex items-center gap-1 text-[11px] font-medium text-pal-muted dark:text-pal-lilac'
                    : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-pal-lilac/35 dark:bg-white/[0.08] text-[11px] font-semibold text-pal-deep dark:text-pal-mist'
                }
              >
                <StickyNote className="w-3 h-3" />
                <span>Appunti</span>
              </span>
            )}
            {matchedTags &&
              matchedTags.map((tag) =>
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
