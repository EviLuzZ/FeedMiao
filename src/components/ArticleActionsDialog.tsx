import { useEffect, useRef, useState } from 'react';
import { Bookmark, BookOpen, CheckCheck, CircleDot, Copy, ExternalLink, EyeOff, Share2, X } from 'lucide-react';
import { shareArticle } from '../lib/clientRss';
import { useBackHandler } from '../lib/backNavigation';
import { isSafeHttpUrl, type Article } from '../types/feed';

interface Props {
  article: Article;
  read: boolean;
  saved: boolean;
  onClose: () => void;
  onToggleRead: () => void;
  onToggleSave: () => void;
  onHide?: () => void;
  onExternalRead: () => void;
  onOpenPreview?: () => void;
}

export function ArticleActionsDialog({ article, read, saved, onClose, onToggleRead, onToggleSave, onHide, onExternalRead, onOpenPreview }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState('');
  const safeLink = isSafeHttpUrl(article.link) ? article.link : '';
  useBackHandler(true, 115, () => { onClose(); return true; });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(safeLink); setNotice('Link copiato'); return; } catch { /* legacy fallback */ }
      }
      const input = document.createElement('textarea');
      input.value = safeLink; input.readOnly = true; input.style.cssText = 'position:fixed;opacity:0;';
      document.body.appendChild(input);
      try { input.select(); setNotice(document.execCommand('copy') ? 'Link copiato' : 'Copia non riuscita'); }
      finally { input.remove(); panel.current?.focus(); }
    } catch { setNotice('Copia non riuscita'); }
  };
  const buttonClass = 'w-full min-h-[48px] px-3 flex items-center gap-3 text-left rounded-xl hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] text-sm font-medium disabled:opacity-40';
  const iconClass = 'w-[19px] h-[19px] shrink-0 text-pal-royal dark:text-pal-amethyst';
  return (
    <div className="fixed inset-0 z-[70] bg-black/45 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="article-actions-heading"
        onClick={e => e.stopPropagation()}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
          if (e.key === 'Tab') {
            const focusable = panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]');
            if (!focusable?.length) return;
            const first = focusable[0], last = focusable[focusable.length - 1];
            if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
          }
        }}
        className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist p-4 safe-pb shadow-xl outline-none">
        <div className="flex items-start gap-3 pb-3 border-b border-pal-lilac/50 dark:border-white/10">
          <div className="flex-1 min-w-0">
            <h2 id="article-actions-heading" className="font-semibold text-lg">Azioni articolo</h2>
            <p className="text-sm text-pal-muted dark:text-pal-lilac line-clamp-2 mt-1">{article.title}</p>
          </div>
          <button type="button" className="w-10 h-10 rounded-xl flex items-center justify-center" aria-label="Chiudi azioni" onClick={onClose}><X className="w-5 h-5"/></button>
        </div>
        <div className="py-2">
          <button type="button" className={buttonClass} onClick={() => { onToggleRead(); onClose(); }}>{read ? <CircleDot className={iconClass}/> : <CheckCheck className={iconClass}/>} {read ? 'Segna come non letto' : 'Segna come letto'}</button>
          <button type="button" className={buttonClass} onClick={() => { onToggleSave(); onClose(); }}><Bookmark className={iconClass}/> {saved ? 'Rimuovi dai salvati' : 'Salva articolo'}</button>
          <button type="button" className={buttonClass} disabled={!safeLink} onClick={async () => {
            const result = await shareArticle(article.title, safeLink);
            if (result === 'shared' || result === 'cancelled') onClose();
            else setNotice(result === 'copied' ? 'Link copiato' : 'Condivisione non riuscita');
          }}><Share2 className={iconClass}/> Condividi</button>
          <button type="button" className={buttonClass} disabled={!safeLink} onClick={() => void copy()}><Copy className={iconClass}/> Copia link</button>
          {onOpenPreview&&<button type="button" className={buttonClass} onClick={onOpenPreview}><BookOpen className={iconClass}/> Dettagli e note</button>}
          {safeLink && <a className={buttonClass} href={safeLink} target="_blank" rel="noopener noreferrer" onClick={() => { onExternalRead(); onClose(); }}><ExternalLink className={iconClass}/> Apri nel browser</a>}
          {onHide && <button type="button" className={buttonClass} onClick={() => { onHide(); onClose(); }}><EyeOff className={iconClass}/> Nascondi da Oggi e Feed</button>}
        </div>
        {notice && <p role="status" className="text-xs px-3 pb-2 text-pal-royal dark:text-pal-amethyst">{notice}</p>}
      </div>
    </div>
  );
}
