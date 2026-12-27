import { ArrowLeft, ChevronRight, Newspaper } from 'lucide-react';
import { type DigestSnapshot, type DigestItem } from '../lib/digestNotification';
import { formatRelativeTimeIt } from '../types/feed';

interface Props {
  digest: DigestSnapshot;
  readKeys: ReadonlySet<string>;
  onBack: () => void;
  backLabel?: string;
  onOpenArticle: (item: DigestItem) => void;
  onOpenFeed: () => void;
}

export function DigestView({ digest, readKeys, onBack, onOpenArticle, onOpenFeed, backLabel = 'Torna agli avvisi' }: Props) {
  const date = new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(digest.createdAt));
  return (
    <section className="max-w-2xl mx-auto space-y-4 pb-6 text-pal-deep dark:text-pal-mist">
      <header className="flex items-center gap-1.5">
        <button type="button" onClick={onBack} aria-label={backLabel} className="min-w-[48px] min-h-[48px] -ml-2.5 rounded-xl flex items-center justify-center hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06]"><ArrowLeft className="w-5 h-5" /></button>
        <div className="min-w-0">
          <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold tracking-tight">{digest.scheduled ? 'Riepilogo del giorno' : 'Anteprima riepilogo'}</h1>
          <p className="text-xs text-pal-muted dark:text-pal-lilac/80">{date}{digest.items.length ? ' · ' + digest.items.length + (digest.items.length === 1 ? ' notizia' : ' notizie') : ''}</p>
        </div>
      </header>
      {digest.items.length > 0 ? (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.08] overflow-hidden">
          {digest.items.map(item => (
            <button type="button" key={item.link} onClick={() => onOpenArticle(item)} className="w-full flex items-start gap-3 p-4 text-left hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] min-h-[64px]">
              <span className="w-9 h-9 rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0"><Newspaper className="w-[18px] h-[18px]" /></span>
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex items-baseline gap-2 text-[11px] text-pal-muted dark:text-pal-lilac/80">
                  <span className="truncate">{item.sourceName}</span>
                  {item.publishedAt && <span className="shrink-0">{formatRelativeTimeIt(item.publishedAt)}</span>}
                </span>
                <span className={'block text-[15px] leading-snug break-words ' + (readKeys.has(item.articleKey) ? 'font-medium text-pal-muted dark:text-pal-lilac' : 'font-semibold')}>{item.title}</span>
                {item.excerpt && <span className="block text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/80 line-clamp-2">{item.excerpt}</span>}
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 mt-2 text-pal-muted dark:text-pal-lilac/70" />
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-3">
          {digest.summary && <p className="text-sm leading-relaxed">{digest.summary}</p>}
          <p className="text-sm text-pal-muted dark:text-pal-lilac/80">L’elenco degli articoli non è disponibile per questo riepilogo.</p>
          <button type="button" onClick={onOpenFeed} className="min-h-[44px] px-4 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg text-sm font-semibold">Apri feed</button>
        </div>
      )}
    </section>
  );
}
