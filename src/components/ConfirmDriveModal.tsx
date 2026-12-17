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
  if (!pending) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={() => !busy && onCancel()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-drive-title"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#16191F] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-zinc-200/80 dark:border-zinc-800">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                pending.destructive
                  ? 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
                  : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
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
                className="font-editorial text-lg font-semibold text-zinc-900 dark:text-zinc-50"
              >
                {pending.title}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                Google Drive · {SYNC_FILENAME}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Annulla operazione"
            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-xl text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            {pending.description}
          </p>

          {pending.items && pending.items.length > 0 && (
            <ul className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 px-4 py-3 space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300 max-h-36 overflow-y-auto">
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
              className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors"
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium text-white disabled:opacity-60 transition-colors ${
                pending.destructive
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-blue-700 hover:bg-blue-800'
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
