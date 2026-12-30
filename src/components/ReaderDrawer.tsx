import {duplicatedLeadImageIndex} from '../lib/readerImages';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  CheckCheck,
  CircleDot,
  ExternalLink,
  Highlighter,
  Layers,
  ListCollapse,
  Loader2,
  Pause,
  Play,
  Plus,
  Share2,
  Square,
  StickyNote,
  Volume2,
  X,
} from 'lucide-react';
import type { ArticleAnnotation } from '../lib/articleAnnotations';
import {
  buildOfflineExtractiveSummary,
  type ArticleSummary,
} from '../lib/articleSummary';
import { useBackHandler } from '../lib/backNavigation';
import { fetchFullArticle, shareArticle } from '../lib/clientRss';
import { isTelegramPostUrl } from '../lib/telegram';
import {
  buildArticleSpeechText,
  DEFAULT_TTS_RATE,
  DEFAULT_TTS_VOICE,
  formatTtsRate,
  listDeviceItalianVoices,
  listItalianBrowserVoices,
  TTS_RATE_OPTIONS,
  type TtsRate,
  type TtsVoiceId,
} from '../lib/tts';
import { useSpeechPlayer } from '../hooks/useSpeechPlayer';
import {
  formatRelativeTimeIt,
  isSafeHttpUrl,
  type Article,
  type ArticleBlock,
  type FullArticleContent,
} from '../types/feed';
import {useImageLoadingPolicy} from '../lib/performancePrefs';
import { imageFailureCache } from '../lib/imageFailureCache';
import { isNetworkOnline } from '../lib/networkAvailability';
import { ArticleImage, SourceFavicon } from './ArticleImage';

interface ReaderDrawerProps {
  article: Article | null;
  onClose: () => void;
  onReadingComplete?: (article: Article, durationSec: number) => void;
  onExternalRead?: (article: Article) => void;
  onImageResolved?: (articleKey: string, imageUrl: string) => void;
  isSaved?: boolean;
  onToggleSave?: (article: Article) => void;
  isRead?: boolean;
  onToggleRead?: (article: Article) => void;
  annotation?: ArticleAnnotation;
  collections?: string[];
  onUpdateAnnotation?: (
    articleKey: string,
    patch: Partial<Pick<ArticleAnnotation, 'note' | 'highlights' | 'collection'>>
  ) => void;
  onCreateCollection?: (name: string) => void;
  relatedArticles?: Article[];
  onOpenRelated?: (article: Article) => void;
  autoSummarize?: boolean;
  autoSpeak?: boolean;
  ttsVoice?: TtsVoiceId;
  ttsDeviceVoiceUri?: string;
  ttsRate?: TtsRate;
  onSetTtsRate?: (rate: TtsRate) => void;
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
  const {autoLoad,network}=useImageLoadingPolicy();
  const [manual,setManual]=useState(false);
  const [failed, setFailed] = useState(false);
  const failedOffline=useRef(false);
  useEffect(()=>{setFailed(false);setManual(false);failedOffline.current=false;},[src]);
  useEffect(()=>{if(network.online&&failedOffline.current){failedOffline.current=false;setFailed(false);}},[network.online]);
  if (!isSafeHttpUrl(src) || (autoLoad&&!manual&&(failed||imageFailureCache.isBlocked(src)))) return null;
  const retry=()=>{imageFailureCache.retry(src);setManual(true);setFailed(false);};

  return (
    <figure className="my-5 space-y-2">
      {(!autoLoad&&!manual)||failed?<button type="button" onClick={retry} className="w-full min-h-[72px] rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-sm font-medium text-pal-royal dark:text-pal-amethyst">Carica immagine</button>:<img
        src={src}
        alt={alt}
        loading={manual?'eager':'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={()=>imageFailureCache.retry(src)}
        onError={() => {const online=network.online&&isNetworkOnline();failedOffline.current=!online;imageFailureCache.failed(src,online);setFailed(true);}}
        className="w-full rounded-xl object-cover max-h-[420px] bg-pal-lilac/25 dark:bg-pal-deep"
      />}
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
  isRead = false,
  onToggleRead,
  annotation,
  collections = [],
  onUpdateAnnotation,
  onCreateCollection,
  relatedArticles = [],
  onOpenRelated,
  autoSummarize = false,
  autoSpeak = false,
  ttsVoice = DEFAULT_TTS_VOICE,
  ttsDeviceVoiceUri = '',
  ttsRate = DEFAULT_TTS_RATE,
  onSetTtsRate,
}: ReaderDrawerProps) {
  const onCompleteRef = useRef(onReadingComplete);
  onCompleteRef.current = onReadingComplete;
  const onImageResolvedRef = useRef(onImageResolved);
  onImageResolvedRef.current = onImageResolved;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const [fullContent, setFullContent] = useState<FullArticleContent | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const [fullFetchDoneKey, setFullFetchDoneKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [summary, setSummary] = useState<ArticleSummary | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryNotice, setSummaryNotice] = useState<string | null>(null);
  const autoSummarizeTriggeredRef = useRef<string | null>(null);
  const autoSpeakTriggeredRef = useRef<string | null>(null);

  const [audioPanelOpen, setAudioPanelOpen] = useState(false);
  const [notesPanelOpen, setNotesPanelOpen] = useState(false);
  const [newCollectionInput, setNewCollectionInput] = useState('');
  const [localRate, setLocalRate] = useState<TtsRate>(ttsRate);
  useEffect(() => {
    setLocalRate(ttsRate);
  }, [ttsRate]);

  const speech = useSpeechPlayer({
    voice: ttsVoice,
    rate: localRate,
    deviceVoiceUri: ttsDeviceVoiceUri,
  });
  const stopSpeechRef = useRef(speech.stop);
  stopSpeechRef.current = speech.stop;
  const [deviceVoiceLabel, setDeviceVoiceLabel] = useState<string>(() => {
    const voices = listItalianBrowserVoices();
    const chosen = ttsDeviceVoiceUri
      ? voices.find((v) => v.uri === ttsDeviceVoiceUri)
      : voices[0];
    return chosen ? chosen.name : 'Voce del dispositivo';
  });

  useEffect(() => {
    let active = true;
    void listDeviceItalianVoices().then((voices) => {
      if (!active) return;
      const chosen = ttsDeviceVoiceUri
        ? voices.find((v) => v.uri === ttsDeviceVoiceUri)
        : voices[0];
      setDeviceVoiceLabel(chosen ? chosen.name : 'Voce del dispositivo');
    });
    return () => {
      active = false;
    };
  }, [ttsDeviceVoiceUri]);

  useEffect(() => {
    setCopied(false);
    setSummary(null);
    setSummaryOpen(false);
    setSummaryNotice(null);
    setAudioPanelOpen(false);
    setNotesPanelOpen(false);
    setNewCollectionInput('');
    autoSummarizeTriggeredRef.current = null;
    autoSpeakTriggeredRef.current = null;
    stopSpeechRef.current();
    return () => {
      stopSpeechRef.current();
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, [article?.articleKey]);

  useBackHandler(Boolean(article), 90, () => {
    onClose();
    return true;
  });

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

  const isTelegramPost = Boolean(article && isTelegramPostUrl(article.link));

  // Fetch the complete article text automatically so the user can read inside the app
  useEffect(() => {
    if (!article || !isSafeHttpUrl(article.link) || isTelegramPostUrl(article.link)) {
      setFullContent(null);
      setLoadingFull(false);
      setFullFetchDoneKey(article?.articleKey ?? null);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    const currentKey = article.articleKey;

    setFullContent(null);
    setLoadingFull(true);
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
      .catch(() => {
        // Keep article preview and show direct external button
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
  }, [article?.articleKey, article?.link]);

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

  const computeSummary = useCallback(() => {
    if (!article) return;
    const extracted = buildOfflineExtractiveSummary(article, fullContent);
    setSummaryOpen(true);
    if (!extracted) {
      setSummary(null);
      setSummaryNotice(
        'Testo dell’articolo insufficiente per estrarre punti chiave.'
      );
      return;
    }
    setSummaryNotice(null);
    setSummary(extracted);
  }, [article, fullContent]);

  const handleToggleSummary = useCallback(() => {
    if (summaryOpen) {
      setSummaryOpen(false);
      return;
    }
    computeSummary();
  }, [summaryOpen, computeSummary]);

  const handleToggleListen = useCallback(() => {
    if (!article) return;
    if (speech.status === 'playing' || speech.status === 'paused' || speech.status === 'loading') {
      speech.stop();
      setAudioPanelOpen(false);
      return;
    }
    const speechText = buildArticleSpeechText(article, fullContent);
    setAudioPanelOpen(true);
    speech.play(speechText, {
      voice: ttsVoice,
      key: article.articleKey,
      preferDevice: true,
      deviceVoiceUri: ttsDeviceVoiceUri,
    });
  }, [article, fullContent, speech, ttsVoice, ttsDeviceVoiceUri]);

  const handleCycleRate = useCallback(() => {
    const idx = TTS_RATE_OPTIONS.indexOf(localRate);
    const nextRate = TTS_RATE_OPTIONS[(idx + 1) % TTS_RATE_OPTIONS.length];
    setLocalRate(nextRate);
    onSetTtsRate?.(nextRate);
  }, [localRate, onSetTtsRate]);

  const handleCloseAudioPanel = useCallback(() => {
    speech.stop();
    setAudioPanelOpen(false);
  }, [speech]);

  // Trigger key-points extraction automatically once full text finishes loading when opened from the card's summary icon
  useEffect(() => {
    if (!article || !autoSummarize || fullFetchDoneKey !== article.articleKey) return;
    if (autoSummarizeTriggeredRef.current === article.articleKey) return;
    autoSummarizeTriggeredRef.current = article.articleKey;
    computeSummary();
  }, [article, autoSummarize, fullFetchDoneKey, computeSummary]);

  // Trigger voice reading automatically when launched from the widget's TTS quick action
  useEffect(() => {
    if (!article || !autoSpeak || fullFetchDoneKey !== article.articleKey) return;
    if (autoSpeakTriggeredRef.current === article.articleKey) return;
    autoSpeakTriggeredRef.current = article.articleKey;
    const speechText = buildArticleSpeechText(article, fullContent);
    setAudioPanelOpen(true);
    speech.play(speechText, {
      voice: ttsVoice,
      key: article.articleKey,
      preferDevice: true,
      deviceVoiceUri: ttsDeviceVoiceUri,
    });
  }, [article, autoSpeak, fullFetchDoneKey, fullContent, speech, ttsVoice, ttsDeviceVoiceUri]);

  // Upgrade an already-open RSS summary automatically once the full article text arrives
  useEffect(() => {
    if (
      !article ||
      !summaryOpen ||
      fullFetchDoneKey !== article.articleKey ||
      !fullContent ||
      fullContent.source !== 'full' ||
      summary?.source === 'full'
    ) {
      return;
    }
    const upgraded = buildOfflineExtractiveSummary(article, fullContent);
    if (upgraded) {
      setSummaryNotice(null);
      setSummary(upgraded);
    }
  }, [article, summaryOpen, fullFetchDoneKey, fullContent, summary?.source]);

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
  const duplicateLeadIndex = duplicatedLeadImageIndex(renderedBlocks, displayHeroImage);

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
              onClick={handleToggleListen}
              aria-pressed={audioPanelOpen}
              aria-label={audioPanelOpen ? 'Ferma ascolto articolo' : 'Ascolta articolo'}
              title={audioPanelOpen ? 'Ferma ascolto' : `Ascolta (${deviceVoiceLabel})`}
              className={`inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl transition-colors ${
                audioPanelOpen
                  ? 'text-pal-deep dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-amethyst/25 hover:bg-pal-lilac/55 dark:hover:bg-pal-amethyst/35'
                  : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20'
              }`}
            >
              {speech.status === 'loading' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleSummary}
              aria-pressed={summaryOpen}
              aria-label={summaryOpen ? 'Nascondi punti chiave' : 'Mostra punti chiave'}
              title={summaryOpen ? 'Nascondi punti chiave' : 'Punti chiave'}
              className={`inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl transition-colors ${
                summaryOpen
                  ? 'text-pal-deep dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-amethyst/25 hover:bg-pal-lilac/55 dark:hover:bg-pal-amethyst/35'
                  : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20'
              }`}
            >
              <ListCollapse className="w-4 h-4" />
            </button>
            {onToggleRead && (
              <button
                type="button"
                onClick={() => onToggleRead(article)}
                aria-pressed={isRead}
                aria-label={isRead ? 'Segna come non letto' : 'Segna come letto'}
                title={isRead ? 'Segna come non letto' : 'Segna come letto'}
                className={`inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl transition-colors ${
                  isRead
                    ? 'text-pal-deep dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-amethyst/25 hover:bg-pal-lilac/55 dark:hover:bg-pal-amethyst/35'
                    : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20'
                }`}
              >
                {isRead ? (
                  <CheckCheck className="w-4 h-4" />
                ) : (
                  <CircleDot className="w-4 h-4" />
                )}
              </button>
            )}
            {onUpdateAnnotation && (
              <button
                type="button"
                onClick={() => setNotesPanelOpen((prev) => !prev)}
                aria-pressed={notesPanelOpen}
                aria-label="Appunti ed evidenziazioni"
                title="Appunti ed evidenziazioni"
                className={`inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-xl transition-colors ${
                  notesPanelOpen || (annotation && (annotation.note.trim() || annotation.highlights.length > 0 || annotation.collection))
                    ? 'text-pal-deep dark:text-pal-mist bg-pal-lilac/40 dark:bg-pal-amethyst/25 hover:bg-pal-lilac/55 dark:hover:bg-pal-amethyst/35'
                    : 'text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20'
                }`}
              >
                <StickyNote className="w-4 h-4" />
              </button>
            )}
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

          {/* Listen & On-device Key Points Trigger & Panels */}
          <div className="mt-5 space-y-3">
            <div className={`grid gap-1.5 ${onUpdateAnnotation?'grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)]':'grid-cols-2'}`}>
              <button
                type="button"
                onClick={handleToggleListen}
                aria-pressed={audioPanelOpen}
                className={`inline-flex min-w-0 min-h-11 justify-center items-center gap-1 px-1.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors ${
                  audioPanelOpen
                    ? 'bg-pal-lilac/45 dark:bg-pal-amethyst/25 text-pal-deep dark:text-pal-mist border border-pal-lilac dark:border-pal-amethyst/40 hover:bg-pal-lilac/60 dark:hover:bg-pal-amethyst/35'
                    : 'bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg'
                }`}
              >
                {speech.status === 'loading' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : audioPanelOpen && speech.status === 'playing' ? (
                  <Square className="w-3 h-3 fill-current" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {speech.status === 'loading'
                    ? 'Attendi…'
                    : audioPanelOpen
                      ? 'Ferma'
                      : 'Ascolta'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleSummary}
                aria-pressed={summaryOpen}
                className={`inline-flex min-w-0 min-h-11 justify-center items-center gap-1 px-1.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors ${
                  summaryOpen
                    ? 'bg-pal-lilac/45 dark:bg-pal-amethyst/25 text-pal-deep dark:text-pal-mist border border-pal-lilac dark:border-pal-amethyst/40 hover:bg-pal-lilac/60 dark:hover:bg-pal-amethyst/35'
                    : 'bg-white dark:bg-pal-dark-bg/80 border border-pal-lilac/85 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-deep'
                }`}
              >
                <ListCollapse className="w-3.5 h-3.5" />
                <span>
                  Punti chiave
                </span>
              </button>

              {onUpdateAnnotation && (
                <button
                  type="button"
                  onClick={() => setNotesPanelOpen((prev) => !prev)}
                  aria-pressed={notesPanelOpen}
                  className={`inline-flex min-w-0 min-h-11 justify-center items-center gap-1 px-1.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors ${
                    notesPanelOpen
                      ? 'bg-pal-lilac/45 dark:bg-pal-amethyst/25 text-pal-deep dark:text-pal-mist border border-pal-lilac dark:border-pal-amethyst/40 hover:bg-pal-lilac/60 dark:hover:bg-pal-amethyst/35'
                      : 'bg-white dark:bg-pal-dark-bg/80 border border-pal-lilac/85 dark:border-pal-amethyst/30 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-pal-deep'
                  }`}
                >
                  <Highlighter className="w-3.5 h-3.5" />
                  <span>
                    Appunti
                  </span>
                </button>
              )}

            </div>
              {loadingFull && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 text-xs text-pal-muted dark:text-pal-lilac"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-pal-royal dark:text-pal-lilac" />
                  <span>Caricamento articolo completo…</span>
                </span>
              )}

            {audioPanelOpen && (
              <div
                aria-live="polite"
                className="rounded-2xl bg-white dark:bg-pal-dark-bg/85 border border-pal-lilac/85 dark:border-pal-amethyst/30 p-3.5 sm:p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      disabled={speech.status === 'loading'}
                      onClick={() => {
                        if (speech.status === 'idle' || speech.status === 'error') {
                          const speechText = buildArticleSpeechText(article, fullContent);
                          speech.play(speechText, {
                            voice: ttsVoice,
                            key: article.articleKey,
                            preferDevice: true,
                            deviceVoiceUri: ttsDeviceVoiceUri,
                          });
                        } else {
                          speech.togglePlayPause();
                        }
                      }}
                      aria-label={speech.status === 'playing' ? 'Metti in pausa' : 'Riproduci'}
                      className="inline-flex items-center justify-center h-9 w-9 rounded-full bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg transition-colors shrink-0 disabled:opacity-60"
                    >
                      {speech.status === 'loading' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : speech.status === 'playing' ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-pal-deep dark:text-pal-mist truncate">
                        {deviceVoiceLabel}
                      </p>
                      <p className="text-[11px] text-pal-muted dark:text-pal-lilac truncate">
                        {speech.status === 'loading'
                          ? 'Avvio voce…'
                          : speech.status === 'paused'
                            ? 'In pausa'
                            : speech.status === 'error'
                              ? speech.errorMessage || 'Errore audio'
                              : speech.totalChunks > 1
                                ? `Lettura gratuita · parte ${speech.chunkIndex + 1} di ${speech.totalChunks}`
                                : 'Lettura gratuita · voce del dispositivo'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleCycleRate}
                      aria-label={`Velocità di lettura ${formatTtsRate(localRate)}, tocca per cambiare`}
                      title="Cambia velocità di lettura"
                      className="inline-flex items-center justify-center min-w-[44px] h-8 px-2 rounded-lg bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-[11px] font-mono tabular-nums font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-deep transition-colors"
                    >
                      {formatTtsRate(localRate)}
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseAudioPanel}
                      aria-label="Chiudi lettore audio"
                      className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {speech.totalChunks > 1 && (speech.status === 'playing' || speech.status === 'paused' || speech.status === 'loading') && (
                  <div className="pt-0.5">
                    <div className="h-1.5 w-full rounded-full bg-pal-lilac/40 dark:bg-pal-deep overflow-hidden">
                      <div
                        className="h-full rounded-full bg-pal-royal dark:bg-pal-amethyst transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(4, Math.round(((speech.chunkIndex + 1) / speech.totalChunks) * 100)))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {summaryOpen && (
              <div
                aria-live="polite"
                className="rounded-2xl bg-white dark:bg-pal-dark-bg/85 border border-pal-lilac/85 dark:border-pal-amethyst/30 p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-editorial font-semibold text-pal-deep dark:text-pal-mist">
                    <ListCollapse className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
                    <span>Punti chiave</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSummaryOpen(false)}
                    aria-label="Chiudi punti chiave"
                    className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {summaryNotice ? (
                  <p className="text-xs leading-relaxed text-pal-muted dark:text-pal-lilac">
                    {summaryNotice}
                  </p>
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
                    <p className="pt-1 text-xs text-pal-muted dark:text-pal-lilac">
                      {summary.source === 'full'
                        ? 'Estratto dal testo completo dell’articolo'
                        : 'Estratto dall’anteprima RSS'}
                    </p>
                  </div>
                ) : null}
              </div>
            )}
            {notesPanelOpen && onUpdateAnnotation && (
              <div className="rounded-2xl bg-white dark:bg-pal-dark-bg/85 border border-pal-lilac/85 dark:border-pal-amethyst/30 p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-editorial font-semibold text-pal-deep dark:text-pal-mist">
                    <StickyNote className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
                    <span>Appunti, raccolta ed evidenziazioni</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotesPanelOpen(false)}
                    aria-label="Chiudi appunti"
                    className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Collection picker */}
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
                    Raccolta
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {collections.map((col) => {
                      const active = annotation?.collection === col;
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() =>
                            onUpdateAnnotation(article.articleKey, {
                              collection: active ? '' : col,
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-pal-royal border-pal-royal text-pal-mist dark:bg-pal-amethyst dark:border-pal-amethyst dark:text-pal-dark-bg'
                              : 'bg-pal-mist dark:bg-pal-dark-card border-pal-lilac/75 dark:border-pal-amethyst/25 text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30'
                          }`}
                        >
                          {col}
                        </button>
                      );
                    })}
                  </div>
                  {onCreateCollection && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const name = newCollectionInput.trim();
                        if (!name) return;
                        onCreateCollection(name);
                        onUpdateAnnotation(article.articleKey, { collection: name });
                        setNewCollectionInput('');
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        type="text"
                        value={newCollectionInput}
                        onChange={(e) => setNewCollectionInput(e.target.value)}
                        placeholder="Nuova raccolta…"
                        maxLength={32}
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 text-xs text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-1 focus:ring-pal-amethyst"
                      />
                      <button
                        type="submit"
                        disabled={!newCollectionInput.trim()}
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-pal-royal/12 dark:bg-pal-amethyst/20 text-xs font-semibold text-pal-royal dark:text-pal-lilac disabled:opacity-45"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Crea</span>
                      </button>
                    </form>
                  )}
                </div>

                {/* Personal Note */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="reader-personal-note"
                    className="block text-[11px] font-medium text-pal-muted dark:text-pal-lilac"
                  >
                    Nota personale
                  </label>
                  <textarea
                    id="reader-personal-note"
                    rows={3}
                    maxLength={2000}
                    value={annotation?.note ?? ''}
                    onChange={(e) =>
                      onUpdateAnnotation(article.articleKey, { note: e.target.value })
                    }
                    placeholder="Scrivi un pensiero, un promemoria o un commento su questo articolo…"
                    className="w-full p-2.5 rounded-xl bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/25 text-xs leading-relaxed text-pal-deep dark:text-pal-mist placeholder:text-pal-subtle focus:outline-none focus:ring-2 focus:ring-pal-amethyst resize-y"
                  />
                </div>

                {/* Highlights List */}
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
                    Frasi evidenziate ({annotation?.highlights.length ?? 0}) · tocca un paragrafo qui sotto per evidenziarlo
                  </p>
                  {annotation && annotation.highlights.length > 0 && (
                    <div className="space-y-1.5">
                      {annotation.highlights.map((hl) => (
                        <div
                          key={hl}
                          className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/20 dark:border-pal-lilac/25"
                        >
                          <p className="text-xs leading-relaxed text-pal-deep dark:text-pal-mist italic">
                            “{hl}”
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateAnnotation(article.articleKey, {
                                highlights: annotation.highlights.filter((item) => item !== hl),
                              })
                            }
                            aria-label="Rimuovi evidenziazione"
                            className="inline-flex items-center justify-center h-6 w-6 rounded-lg text-pal-muted dark:text-pal-lilac hover:bg-pal-royal/20 shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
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
                  if (idx === duplicateLeadIndex) return block.caption ? <p key={key} className="text-xs text-pal-muted dark:text-pal-lilac italic">{block.caption}</p> : null;
                  return (
                    <InlineArticleImage
                      key={key}
                      src={block.src}
                      alt={block.alt || article.title}
                      caption={block.caption}
                    />
                  );
                }
                const textValue = block.text;
                const isHighlighted = Boolean(
                  annotation?.highlights.includes(textValue)
                );
                const canToggleHighlight = Boolean(
                  onUpdateAnnotation && (notesPanelOpen || isHighlighted)
                );
                return (
                  <p
                    key={key}
                    onClick={
                      canToggleHighlight && onUpdateAnnotation
                        ? () => {
                            const current = annotation?.highlights ?? [];
                            const next = isHighlighted
                              ? current.filter((item) => item !== textValue)
                              : [...current, textValue.slice(0, 600)];
                            onUpdateAnnotation(article.articleKey, { highlights: next });
                          }
                        : undefined
                    }
                    title={
                      canToggleHighlight
                        ? isHighlighted
                          ? 'Tocca per rimuovere evidenziazione'
                          : 'Tocca per evidenziare questo paragrafo'
                        : undefined
                    }
                    className={`rounded-lg transition-colors ${
                      isHighlighted
                        ? 'bg-pal-royal/14 dark:bg-pal-amethyst/26 px-2.5 py-1.5 -mx-2.5 border-l-2 border-pal-royal dark:border-pal-amethyst'
                        : canToggleHighlight
                          ? 'cursor-pointer hover:bg-pal-royal/8 dark:hover:bg-pal-amethyst/14 px-2 py-0.5 -mx-2'
                          : ''
                    }`}
                  >
                    {textValue}
                  </p>
                );
              })
            ) : !loadingFull ? (
              <p>
                {article.excerpt ||
                  'Non è stato possibile estrarre il testo da questo sito.'}
              </p>
            ) : null}
          </div>

          {relatedArticles.length > 0 && (
            <div className="mt-8 rounded-2xl bg-white dark:bg-pal-dark-bg/85 border border-pal-lilac/80 dark:border-pal-amethyst/28 p-4 sm:p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-pal-royal dark:text-pal-lilac">
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Anche su altre {relatedArticles.length} {relatedArticles.length === 1 ? 'fonte' : 'fonti'}</span>
              </div>
              <div className="divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/18">
                {relatedArticles.map((rel) => (
                  <button
                    key={rel.articleKey}
                    type="button"
                    onClick={() => onOpenRelated?.(rel)}
                    className="w-full py-2.5 text-left hover:opacity-80 transition-opacity"
                  >
                    <p className="text-[11px] font-medium text-pal-muted dark:text-pal-lilac">
                      {rel.sourceName} · {formatRelativeTimeIt(rel.publishedAt)}
                    </p>
                    <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist line-clamp-2">
                      {rel.title}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!isTelegramPost && !loadingFull && !showingFullArticle && safeHref && (
            <div className="mt-6">
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onExternalRead?.(article)}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors"
              >
                <span>Apri articolo</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          )}

          <div className="mt-8 pt-5 border-t border-pal-lilac/60 dark:border-pal-amethyst/20 flex flex-wrap items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-xs text-pal-muted dark:text-pal-lilac">
              <BookOpen className="w-3.5 h-3.5 text-pal-royal dark:text-pal-lilac" />
              <span>
                {isTelegramPost
                  ? 'Post Telegram'
                  : showingFullArticle
                    ? 'Lettura in app'
                    : 'Anteprima RSS'}{' '}
                · {article.sourceName}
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
                      <span>{isTelegramPost ? 'Apri su Telegram' : 'Apri fonte originale'}</span>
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
