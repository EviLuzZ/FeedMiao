import { Bookmark, BookOpen, Globe, PackageSearch, Send, Video, X } from 'lucide-react';
import { useBackHandler } from '../lib/backNavigation';
import type { IncomingSharedPayload } from '../lib/shareTarget';

interface ShareActionModalProps {
  payload: IncomingSharedPayload | null;
  onClose: () => void;
  onSaveArticle: (payload: IncomingSharedPayload) => void;
  onOpenInReader: (payload: IncomingSharedPayload) => void;
  onAddFeed: (payload: IncomingSharedPayload) => void;
  onTrackAmazon: (payload: IncomingSharedPayload) => void;
  onAddTelegram: (payload: IncomingSharedPayload) => void;
  onOpenYouTube?: (payload: IncomingSharedPayload) => void;
}

export function ShareActionModal({
  payload,
  onClose,
  onSaveArticle,
  onOpenInReader,
  onAddFeed,
  onTrackAmazon,
  onAddTelegram,
  onOpenYouTube,
}: ShareActionModalProps) {
  useBackHandler(Boolean(payload), 110, () => {
    onClose();
    return true;
  });

  if (!payload) return null;

  const hostLabel = (() => {
    try {
      return new URL(payload.url).hostname.replace(/^www\./, '');
    } catch {
      return payload.url;
    }
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pal-dark-bg/60 backdrop-blur-xs p-4 safe-pt safe-pb safe-px"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-action-title"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac dark:border-pal-amethyst/30 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full pastel-ribbon" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-pal-lilac/55 dark:border-pal-amethyst/20">
          <div className="min-w-0">
            <h2
              id="share-action-title"
              className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist"
            >
              Link ricevuto
            </h2>
            <p className="mt-0.5 text-xs text-pal-muted dark:text-pal-lilac truncate">
              {payload.title || hostLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="inline-flex items-center justify-center h-9 w-9 rounded-xl text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-2.5">
          <p className="text-[11px] font-mono text-pal-subtle dark:text-pal-lilac/80 truncate px-1">
            {payload.url}
          </p>

          <button
            type="button"
            onClick={() => {
              onSaveArticle(payload);
              onClose();
            }}
            className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-left transition-colors"
          >
            <Bookmark className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Salva nei preferiti</p>
              <p className="text-[11px] opacity-85">Leggilo più tardi anche offline</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenInReader(payload);
              onClose();
            }}
            className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/28 hover:bg-pal-lilac/25 dark:hover:bg-pal-deep text-left transition-colors"
          >
            <BookOpen className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Apri subito nel lettore
              </p>
              <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                Estrae il testo pulito senza distrazioni
              </p>
            </div>
          </button>

          {payload.kind === 'amazon' && (
            <button
              type="button"
              onClick={() => {
                onTrackAmazon(payload);
                onClose();
              }}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/28 hover:bg-pal-lilac/25 dark:hover:bg-pal-deep text-left transition-colors"
            >
              <PackageSearch className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  Segui prezzo su Amazon
                </p>
                <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                  Apri la sezione Offerte con questo prodotto
                </p>
              </div>
            </button>
          )}

          {payload.kind === 'telegram' && (
            <button
              type="button"
              onClick={() => {
                onAddTelegram(payload);
                onClose();
              }}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/28 hover:bg-pal-lilac/25 dark:hover:bg-pal-deep text-left transition-colors"
            >
              <Send className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  Aggiungi canale Telegram
                </p>
                <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                  Apri la sezione Telegram
                </p>
              </div>
            </button>
          )}

          {payload.kind === 'youtube' && onOpenYouTube && (
            <button
              type="button"
              onClick={() => {
                onOpenYouTube(payload);
                onClose();
              }}
              className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/28 hover:bg-pal-lilac/25 dark:hover:bg-pal-deep text-left transition-colors"
            >
              <Video className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                  Apri nella sezione YouTube
                </p>
                <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                  Gestisci video e canali YouTube dedicati
                </p>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onAddFeed(payload);
              onClose();
            }}
            className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-white dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/28 hover:bg-pal-lilac/25 dark:hover:bg-pal-deep text-left transition-colors"
          >
            <Globe className="w-4 h-4 text-pal-royal dark:text-pal-lilac shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-pal-deep dark:text-pal-mist">
                Aggiungi sito come feed RSS
              </p>
              <p className="text-[11px] text-pal-muted dark:text-pal-lilac">
                Cerca il feed di {hostLabel}
              </p>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
