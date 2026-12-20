import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  ExternalLink,
  Loader2,
  RefreshCw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildOfflineExtractiveSummary,
  getCachedSummary,
  requestArticleSummary,
  type ArticleSummary,
} from '../lib/articleSummary';
import { fetchFullArticle, shareArticle } from '../lib/clientRss';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
  type ArticleBlock,
  type FullArticleContent,
} from '../types/feed';
import { ArticleImage, SourceFavicon } from './ArticleImage';

interface ReaderDrawerProps {
  article: Article | null;
  onClose: () => void;
  onReadingComplete?: (article: Article, durationSec: number) => void;
  onExternalRead?: (article: Article) => void;
  onImageResolved?: (articleKey: string, imageUrl: string) => void;
  isSaved?: boolean;
  onToggleSave?: (article: Article) => void;
  autoSummarize?: boolean;
}

const FULL_DATE_FORMATTER = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function InlineArticleImage({
  src,
  alt,
  caption,
}: {
  src: string;
  alt: string;
  caption?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed || !isSafeHttpUrl(src)) return null;

  return (
    <figure className="my-5 space-y-2">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full rounded-xl object-cover max-h-[420px] bg-pal-lilac/25 dark:bg-pal-deep"
      />
      {caption && (
        <figcaption className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

export function ReaderDrawer({
  article,
  onClose,
  onReadingComplete,
  onExternalRead,
  onImageResolved,
  isSaved = false,
  onToggleSave,
  autoSummarize = false,
}: ReaderDrawerProps) {
  const onCompleteRef = useRef(onReadingComplete);
  onCompleteRef.current = onReadingComplete;
  const onImageResolvedRef = useRef(onImageResolved);
  onImageResolvedRef.current = onImageResolved;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const [fullContent, setFullContent] = useState<FullArticleContent | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const [fullFetchDoneKey, setFullFetchDoneKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrySeq, setRetrySeq] = useState(0);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [summary, setSummary] = useState<ArticleSummary | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const summaryAbortRef = useRef<AbortController | null>(null);
  const autoSummarizeTriggeredRef = useRef<string | null>(null);

  useEffect(() => {
    setCopied(false);
    summaryAbortRef.current?.abort();
    summaryAbortRef.current = null;
    setSummaryLoading(false);
    setSummaryError(null);
    autoSummarizeTriggeredRef.current = null;
    if (article?.articleKey) {
      const cached = getCachedSummary(article.articleKey);
      setSummary(cached);
      setSummaryOpen(Boolean(cached && autoSummarize));
    } else {
      setSummary(null);
      setSummaryOpen(false);
    }
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      summaryAbortRef.current?.abort();
    };
  }, [article?.articleKey, autoSummarize]);

  useEffect(() => {
    if (!article) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [article, onClose]);

  // Reset scroll to top when opening a new article
  useEffect(() => {
    if (article && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [article?.articleKey]);

  // Fetch the complete article text automatically so the user can read inside the app
  useEffect(() => {
    if (!article || !isSafeHttpUrl(article.link)) {
      setFullContent(null);
      setLoadingFull(false);
      setLoadError(null);
      setFullFetchDoneKey(article?.articleKey ?? null);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    const currentKey = article.articleKey;

    setFullContent(null);
    setLoadingFull(true);
    setLoadError(null);
    setFullFetchDoneKey(null);

    fetchFullArticle(article.link, controller.signal)
      .then((content) => {
        if (cancelled) return;
        setFullContent(content);
        if (
          content.leadImageUrl &&
          isSafeHttpUrl(content.leadImageUrl) &&
          !article.imageUrl
        ) {
          onImageResolvedRef.current?.(article.articleKey, content.leadImageUrl);
        }
      })
      .catch((err) => {
        if (cancelled || controller.signal.aborted) return;
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : 'Impossibile caricare il testo completo da questo sito.'
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingFull(false);
          setFullFetchDoneKey(currentKey);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [article?.articleKey, article?.link, retrySeq]);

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

  const { renderedBlocks, showingFullArticle, displayReadMinutes } = useMemo(() => {
    if (!article) {
      return {
        renderedBlocks: [] as ArticleBlock[],
        showingFullArticle: false,
        displayReadMinutes: 1,
      };
    }

    const rssBlocks: ArticleBlock[] =
      article.paragraphs.length > 0
        ? article.paragraphs.map((text) => ({ type: 'paragraph', text }))
        : article.excerpt
          ? [{ type: 'paragraph', text: article.excerpt }]
          : [];

    const rssWordCount = rssBlocks.reduce(
      (acc, b) => acc + (b.type === 'paragraph' ? b.text.split(/\s+/).filter(Boolean).length : 0),
      0
    );

    if (
      fullContent &&
      fullContent.blocks.length > 0 &&
      (fullContent.wordCount >= Math.max(35, Math.floor(rssWordCount * 0.85)) ||
        rssWordCount < 40)
    ) {
      return {
        renderedBlocks: fullContent.blocks,
        showingFullArticle: fullContent.source === 'full',
        displayReadMinutes: fullContent.readMinutes || article.readMinutes,
      };
    }

    return {
      renderedBlocks: rssBlocks,
      showingFullArticle: rssWordCount >= 180,
      displayReadMinutes: article.readMinutes,
    };
  }, [article, fullContent]);

  const handleGenerateSummary = useCallback(
    async (forceRegenerate = false) => {
      if (!article) return;
      if (!forceRegenerate) {
        const cached = summary ?? getCachedSummary(article.articleKey);
        if (cached) {
          setSummary(cached);
          setSummaryError(null);
          setSummaryOpen(true);
          return;
        }
      }
      summaryAbortRef.current?.abort();
      const controller = new AbortController();
      summaryAbortRef.current = controller;

      setSummaryOpen(true);
      setSummaryLoading(true);
      setSummaryError(null);
      try {
        const result = await requestArticleSummary(
          article,
          fullContent,
          controller.signal
        );
        if (!controller.signal.aborted) {
          setSummary(result);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setSummaryError(
            err instanceof Error && err.message
              ? err.message
              : 'Impossibile generare il riassunto in questo momento.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setSummaryLoading(false);
        }
      }
    },
    [article, fullContent, summary]
  );

  const handleExtractOffline = useCallback(() => {
    if (!article) return;
    summaryAbortRef.current?.abort();
    const extracted = buildOfflineExtractiveSummary(article, fullContent);
    setSummaryOpen(true);
    setSummaryLoading(false);
    if (!extracted) {
      setSummaryError(
        'Testo dell’articolo insufficiente per estrarre punti chiave in locale.'
      );
      return;
    }
    setSummaryError(null);
    setSummary(extracted);
  }, [article, fullContent]);

  // Trigger summarization automatically once full text finishes loading when opened from the card's summary icon
  useEffect(() => {
    if (!article || !autoSummarize || fullFetchDoneKey !== article.articleKey) return;
    if (autoSummarizeTriggeredRef.current === article.articleKey) return;
    autoSummarizeTriggeredRef.current = article.articleKey;
    void handleGenerateSummary(false);
  }, [article, autoSummarize, fullFetchDoneKey, handleGenerateSummary]);

  if (!article) return null;

  const safeHref = isSafeHttpUrl(article.link) ? article.link : '';
  const relTime = formatRelativeTimeIt(article.publishedAt);
  const parsedDate = article.publishedAt ? new Date(article.publishedAt) : null;
  const fullDate =
    parsedDate && !Number.isNaN(parsedDate.getTime())
      ? FULL_DATE_FORMATTER.format(parsedDate)
      : relTime;

  const displayAuthor = article.author || fullContent?.author || '';
  const displayHeroImage = article.imageUrl || fullContent?.leadImageUrl || '';

  const handleShare = async () => {
    if (!safeHref) return;
    const outcome = await shareArticle(article.title, safeHref);
    if (outcome === 'copied') {
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-pal-dark-bg/60 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-article-title"
    >
      <div
        ref={scrollContainerRef}
        className="w-full max-w-2xl md:max-w-3xl lg:max-w-4xl h-full overflow-y-auto bg-pal-mist dark:bg-pal-dark-card border-l border-pal-lilac/70 dark:border-pal-amethyst/25 shadow-2xl flex flex-col safe-pb"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="bg-pal-mist dark:bg-pal-dark-card safe-pt shrink-0"
          aria-hidden="true"
        >
          <div className="h-1.5 w-full pastel-ribbon" />
        </div>

        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-5 sm:px-6 py-3.5 bg-pal-mist/95 dark:bg-pal-dark-card/95 backdrop-blur-md border-b border-pal-lilac/60 dark:border-pal-amethyst/20">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-pal-deep dark:text-pal-mist min-w-0">
            <SourceFavicon
              src={article.faviconUrl}
              name={article.sourceName}
              size="md"
            />
            <span className="truncate">{article.sourceName}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (summaryOpen && !summaryLoading && summary) {
                  setSummaryOpen(false);
                } else {
                  void handleGenerateSummary(false);
                }
              }}
              aria-pressed={summaryOpen}
              aria-label="Riassumi articolo con Gemini"
              title="Riassumi con Gemini"
              className={`inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl transition-colors ${
                summaryOpen
                  ? 'text-pal-deep dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-amethyst/25 hover:bg-pal-lilac/55 dark:hover:bg-pal-amethyst/35'
                  : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20'
              }`}
            >
              {summaryLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-pal-royal dark:text-pal-lilac" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
            </button>
            {onToggleSave && (
              <button
                type="button"
                onClick={() => onToggleSave(article)}
                aria-pressed={isSaved}
                aria-label={
                  isSaved
                    ? 'Rimuovi dagli articoli salvati'
                    : 'Salva articolo'
                }
                title={isSaved ? 'Rimuovi dai salvati' : 'Salva articolo'}
                className={`inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl transition-colors ${
                  isSaved
                    ? 'text-pal-deep dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-amethyst/25 hover:bg-pal-lilac/55 dark:hover:bg-pal-amethyst/35'
                    : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20'
                }`}
              >
                <Bookmark
                  className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`}
                />
              </button>
            )}
            {safeHref && (
              <>
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label={
                    copied ? 'Link copiato negli appunti' : 'Condividi articolo'
                  }
                  title={copied ? 'Link copiato' : 'Condividi articolo'}
                  className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20 transition-colors"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-pal-royal dark:text-pal-lilac" />
                  ) : (
                    <Share2 className="w-4 h-4" />
                  )}
                </button>
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onExternalRead?.(article)}
                  aria-label="Apri sul sito originale"
                  title="Apri sul sito originale"
                  className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi articolo"
              className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <article className="px-5 sm:px-8 md:px-12 py-6 sm:py-8 md:py-10 flex-1 w-full md:max-w-[760px] md:mx-auto">
          <div className="flex flex-wrap items-center gap-2 text-xs text-pal-muted dark:text-pal-lilac">
            <span>{article.category}</span>
            {fullDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>{fullDate}</span>
              </>
            )}
            {displayReadMinutes > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {displayReadMinutes} min di lettura
                </span>
              </>
            )}
            {displayAuthor && (
              <>
                <span aria-hidden="true">·</span>
                <span>{displayAuthor}</span>
              </>
            )}
          </div>

          <h1
            id="reader-article-title"
            className="mt-3 font-editorial text-2xl sm:text-[1.85rem] md:text-[2.1rem] font-semibold leading-tight text-pal-deep dark:text-pal-mist"
          >
            {article.title}
          </h1>

          <div className="mt-5 aspect-[16/9] w-full overflow-hidden rounded-2xl bg-pal-lilac/30 dark:bg-pal-deep">
            <ArticleImage
              src={displayHeroImage}
              alt={article.title}
              category={article.category}
              sourceName={article.sourceName}
              className="w-full h-full object-cover"
            />
          </div>

          {/* Gemini Article Summary Trigger & Panel */}
          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (summaryOpen && !summaryLoading && summary) {
                    setSummaryOpen(false);
                  } else {
                    void handleGenerateSummary(false);
                  }
                }}
                disabled={summaryLoading}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors disabled:opacity-75 whitespace-nowrap ${
                  summaryOpen && summary
                    ? 'bg-pal-lilac/45 dark:bg-pal-amethyst/25 text-pal-deep dark:text-pal-mist border border-pal-lilac dark:border-pal-amethyst/40 hover:bg-pal-lilac/60 dark:hover:bg-pal-amethyst/35'
                    : 'bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg'
                }`}
              >
                {summaryLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {summaryLoading
                    ? 'Creo il riassunto…'
                    : summaryOpen && summary
                      ? 'Nascondi riassunto'
                      : summary
                        ? 'Mostra riassunto'
                        : 'Riassumi con Gemini'}
                </span>
              </button>

              {loadingFull && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 text-xs text-pal-muted dark:text-pal-lilac"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-pal-royal dark:text-pal-lilac" />
                  <span>Caricamento articolo completo…</span>
                </span>
              )}
            </div>

            {summaryOpen && (
              <div
                aria-live="polite"
                className="rounded-2xl bg-white dark:bg-pal-dark-bg/85 border border-pal-lilac/85 dark:border-pal-amethyst/30 p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-editorial font-semibold text-pal-deep dark:text-pal-mist">
                    <Sparkles className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
                    <span>Riassunto</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSummaryOpen(false)}
                    aria-label="Chiudi riassunto"
                    className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {summaryLoading ? (
                  <div className="space-y-2 py-1">
                    <div className="h-3.5 w-full rounded bg-pal-lilac/40 dark:bg-pal-amethyst/20 animate-pulse" />
                    <div className="h-3.5 w-11/12 rounded bg-pal-lilac/35 dark:bg-pal-amethyst/18 animate-pulse" />
                    <div className="h-3.5 w-3/4 rounded bg-pal-lilac/30 dark:bg-pal-amethyst/15 animate-pulse" />
                  </div>
                ) : summaryError ? (
                  <div className="space-y-3">
                    <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist">
                      {summaryError}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleExtractOffline}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Estrai punti chiave offline</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleGenerateSummary(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/30 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Riprova con Gemini</span>
                      </button>
                    </div>
                  </div>
                ) : summary ? (
                  <div className="space-y-3">
                    <p className="text-sm leading-relaxed text-pal-body dark:text-pal-dark-body">
                      {summary.overview}
                    </p>
                    {summary.keyPoints.length > 0 && (
                      <ul className="list-disc pl-5 space-y-1.5 text-sm leading-relaxed text-pal-body dark:text-pal-dark-body marker:text-pal-royal dark:marker:text-pal-lilac">
                        {summary.keyPoints.map((point, idx) => (
                          <li key={`${article.articleKey}_kp_${idx}`}>{point}</li>
                        ))}
                      </ul>
                    )}
                    <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-pal-muted dark:text-pal-lilac">
                      <span>
                        {summary.source === 'offline'
                          ? 'Estratto offline dal testo dell’articolo · senza Gemini'
                          : `Generato con Gemini · basato su ${
                              summary.source === 'full'
                                ? 'testo completo dell’articolo'
                                : 'anteprima RSS'
                            }`}
                      </span>
                      {summary.source === 'offline' && (
                        <button
                          type="button"
                          onClick={() => void handleGenerateSummary(true)}
                          className="font-semibold text-pal-royal dark:text-pal-lilac hover:underline"
                        >
                          Genera con Gemini
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          <div className="mt-6 max-w-prose space-y-4 text-[15.5px] leading-[1.75] text-pal-body dark:text-pal-dark-body">
            {renderedBlocks.length > 0 ? (
              renderedBlocks.map((block, idx) => {
                const key = `${article.articleKey}_b_${idx}`;
                if (block.type === 'heading') {
                  return (
                    <h2
                      key={key}
                      className="pt-3 font-editorial text-lg sm:text-xl font-semibold leading-snug text-pal-deep dark:text-pal-mist"
                    >
                      {block.text}
                    </h2>
                  );
                }
                if (block.type === 'quote') {
                  return (
                    <blockquote
                      key={key}
                      className="my-4 border-l-3 border-pal-royal dark:border-pal-amethyst pl-4 py-0.5 italic text-pal-deep/90 dark:text-pal-mist/90"
                    >
                      {block.text}
                    </blockquote>
                  );
                }
                if (block.type === 'list') {
                  return (
                    <ul
                      key={key}
                      className="list-disc pl-5 space-y-2 marker:text-pal-royal dark:marker:text-pal-lilac"
                    >
                      {block.items.map((item, liIdx) => (
                        <li key={`${key}_li_${liIdx}`}>{item}</li>
                      ))}
                    </ul>
                  );
                }
                if (block.type === 'image') {
                  return (
                    <InlineArticleImage
                      key={key}
                      src={block.src}
                      alt={block.alt || article.title}
                      caption={block.caption}
                    />
                  );
                }
                return <p key={key}>{block.text}</p>;
              })
            ) : !loadingFull ? (
              <p>
                {article.excerpt ||
                  'Non è stato possibile estrarre il testo da questo sito.'}
              </p>
            ) : null}
          </div>

          {!loadingFull && !showingFullArticle && (
            <div className="mt-6 rounded-2xl bg-white/85 dark:bg-pal-dark-bg/70 border border-pal-lilac/75 dark:border-pal-amethyst/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                {loadError
                  ? 'Questo sito non permette di caricare il testo completo in app (es. articolo riservato agli abbonati o protetto).'
                  : 'Questo sito mostra nel feed solo una parte dell’articolo.'}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setRetrySeq((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Riprova</span>
                </button>
              </div>
            </div>
          )}

          <div className="mt-8 pt-5 border-t border-pal-lilac/60 dark:border-pal-amethyst/20 flex flex-wrap items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-xs text-pal-muted dark:text-pal-lilac">
              <BookOpen className="w-3.5 h-3.5 text-pal-royal dark:text-pal-lilac" />
              <span>
                {showingFullArticle ? 'Lettura in app' : 'Anteprima RSS'} ·{' '}
                {article.sourceName}
              </span>
            </span>
            {(onToggleSave || safeHref) && (
              <div className="flex flex-wrap items-center gap-2">
                {onToggleSave && (
                  <button
                    type="button"
                    onClick={() => onToggleSave(article)}
                    aria-pressed={isSaved}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors ${
                      isSaved
                        ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                        : 'bg-white dark:bg-pal-dark-bg border-pal-lilac/80 dark:border-pal-amethyst/30 hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/50 text-pal-royal dark:text-pal-lilac'
                    }`}
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`}
                    />
                    <span>{isSaved ? 'Salvato' : 'Salva'}</span>
                  </button>
                )}
                {safeHref && (
                  <>
                    <button
                      type="button"
                      onClick={handleShare}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/50 text-xs font-semibold text-pal-royal dark:text-pal-lilac whitespace-nowrap transition-colors"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5" />
                      )}
                      <span>{copied ? 'Link copiato' : 'Condividi'}</span>
                    </button>
                    <a
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onExternalRead?.(article)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/50 text-xs font-semibold text-pal-royal dark:text-pal-lilac whitespace-nowrap transition-colors"
                    >
                      <span>Apri fonte originale</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
