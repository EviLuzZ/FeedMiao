import { useEffect } from 'react';
import { AlertTriangle, Cloud, Loader2, X } from 'lucide-react';
import { SYNC_FILENAME } from '../lib/driveSync';

export interface PendingDriveConfirmation {
  title: string;
  description: string;
  items?: string[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

interface ConfirmDriveModalProps {
  pending: PendingDriveConfirmation | null;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDriveModal({
  pending,
  busy,
  error,
  onCancel,
  onConfirm,
}: ConfirmDriveModalProps) {
  useEffect(() => {
    if (!pending || busy) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending, busy, onCancel]);

  if (!pending) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-pal-dark-bg/60 backdrop-blur-xs p-4 safe-pt safe-pb safe-px"
      onClick={() => !busy && onCancel()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-drive-title"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-pal-mist dark:bg-pal-dark-card border border-pal-lilac dark:border-pal-amethyst/30 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full pastel-ribbon" aria-hidden="true" />

        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-pal-lilac/60 dark:border-pal-amethyst/20">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                pending.destructive
                  ? 'bg-pal-deep text-pal-mist dark:bg-pal-lilac dark:text-pal-dark-bg'
                  : 'bg-pal-lilac text-pal-deep dark:bg-pal-royal dark:text-pal-mist'
              }`}
            >
              {pending.destructive ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <Cloud className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="confirm-drive-title"
                className="font-editorial text-lg font-semibold text-pal-deep dark:text-pal-mist"
              >
                {pending.title}
              </h2>
              <p className="text-xs text-pal-muted dark:text-pal-lilac truncate">
                Google Drive · {SYNC_FILENAME}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Annulla operazione"
            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-xl text-pal-muted dark:text-pal-lilac hover:text-pal-deep dark:hover:text-pal-mist hover:bg-pal-lilac/40 dark:hover:bg-pal-amethyst/20 disabled:opacity-50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <p className="text-sm leading-relaxed text-pal-body dark:text-pal-dark-body">
            {pending.description}
          </p>

          {pending.items && pending.items.length > 0 && (
            <ul className="rounded-xl bg-white/80 dark:bg-pal-dark-bg/60 border border-pal-lilac/70 dark:border-pal-amethyst/25 px-4 py-3 space-y-1.5 text-xs text-pal-deep dark:text-pal-mist max-h-36 overflow-y-auto">
              {pending.items.map((item, idx) => (
                <li key={`${item}_${idx}`} className="truncate">
                  · {item}
                </li>
              ))}
            </ul>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-pal-royal/12 dark:bg-pal-amethyst/20 border border-pal-royal/35 dark:border-pal-lilac/35 px-3.5 py-2.5 text-xs text-pal-deep dark:text-pal-mist"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="px-4 py-2.5 rounded-xl border border-pal-lilac dark:border-pal-amethyst/30 text-sm font-medium text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30 dark:hover:bg-pal-amethyst/15 disabled:opacity-50 transition-colors"
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60 transition-colors ${
                pending.destructive
                  ? 'bg-pal-deep hover:bg-pal-royal text-pal-mist dark:bg-pal-lilac dark:hover:bg-pal-mist dark:text-pal-dark-bg'
                  : 'bg-pal-royal hover:bg-pal-deep text-pal-mist dark:bg-pal-amethyst dark:hover:bg-pal-lilac dark:text-pal-dark-bg'
              }`}
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{pending.confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
