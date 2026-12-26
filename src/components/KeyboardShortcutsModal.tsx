import { Keyboard, X } from 'lucide-react';
import { useBackHandler } from '../lib/backNavigation';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string; label: string }> = [
  { keys: 'J / ↓', label: 'Articolo successivo' },
  { keys: 'K / ↑', label: 'Articolo precedente' },
  { keys: 'Invio', label: 'Apri articolo selezionato' },
  { keys: 'S', label: 'Salva / rimuovi dai salvati' },
  { keys: 'M', label: 'Segna come letto / non letto' },
  { keys: 'O', label: 'Apri link originale' },
  { keys: 'U', label: 'Filtra solo non letti' },
  { keys: 'R', label: 'Aggiorna tutti i feed' },
  { keys: '/', label: 'Cerca nei titoli' },
  { keys: 'Esc', label: 'Chiudi pannello / finestra' },
  { keys: '?', label: 'Mostra questa guida' },
];

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  useBackHandler(open, 105, () => {
    onClose();
    return true;
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pal-dark-bg/60 backdrop-blur-xs p-4 safe-pt safe-pb safe-px"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac dark:border-pal-amethyst/30 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full pastel-ribbon" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-pal-lilac/55 dark:border-pal-amethyst/20">
          <div className="flex items-center gap-2.5">
            <Keyboard className="w-4 h-4 text-pal-royal dark:text-pal-lilac" />
            <h2
              id="shortcuts-modal-title"
              className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist"
            >
              Scorciatoie da tastiera
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi scorciatoie"
            className="inline-flex items-center justify-center h-9 w-9 rounded-xl text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-amethyst/20 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 divide-y divide-pal-lilac/45 dark:divide-pal-amethyst/18">
          {SHORTCUTS.map((item) => (
            <div key={item.keys} className="flex items-center justify-between gap-4 py-2 text-xs">
              <span className="text-pal-deep dark:text-pal-mist">{item.label}</span>
              <kbd className="px-2 py-1 rounded-lg bg-white dark:bg-pal-dark-bg border border-pal-lilac/80 dark:border-pal-amethyst/30 font-mono text-[11px] font-semibold text-pal-royal dark:text-pal-lilac shrink-0">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
