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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14131B]/55 backdrop-blur-xs p-4"
      onClick={() => !busy && onCancel()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-drive-title"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#FFFDF8] dark:bg-[#1D1B26] border border-[#E6DFD0] dark:border-white/12 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full pastel-ribbon" aria-hidden="true" />

        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-[#EAE3D5] dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#1F1D2B] ${
                pending.destructive ? 'bg-[#FCB5B8]' : 'bg-[#B9EDFF]'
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
                className="font-editorial text-lg font-semibold text-[#1F1D2B] dark:text-[#F5F3FA]"
              >
                {pending.title}
              </h2>
              <p className="text-xs text-[#59536B] dark:text-[#B1ABC4] truncate">
                Google Drive · {SYNC_FILENAME}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Annulla operazione"
            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-xl text-[#59536B] hover:text-[#1F1D2B] dark:hover:text-white hover:bg-[#DBD0FA]/30 dark:hover:bg-white/10 disabled:opacity-50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <p className="text-sm leading-relaxed text-[#464158] dark:text-[#C7C2D6]">
            {pending.description}
          </p>

          {pending.items && pending.items.length > 0 && (
            <ul className="rounded-xl bg-[#FFF0AA]/28 dark:bg-white/5 border border-[#F0DC7A]/60 dark:border-white/10 px-4 py-3 space-y-1.5 text-xs text-[#1F1D2B] dark:text-[#E5E1F2] max-h-36 overflow-y-auto">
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
              className="rounded-xl bg-[#FCB5B8]/35 dark:bg-[#FCB5B8]/15 border border-[#F29BA0] dark:border-[#FCB5B8]/35 px-3.5 py-2.5 text-xs text-[#1F1D2B] dark:text-[#FFD6D8]"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="px-4 py-2.5 rounded-xl border border-[#E6DFD0] dark:border-white/15 text-sm font-medium text-[#464158] dark:text-[#D5CFE5] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50 transition-colors"
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-[#1F1D2B] border disabled:opacity-60 transition-colors ${
                pending.destructive
                  ? 'bg-[#FCB5B8] hover:bg-[#F99EA3] border-[#F0979C]'
                  : 'bg-[#DBD0FA] hover:bg-[#CEC0F8] border-[#C5B4F4]'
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
