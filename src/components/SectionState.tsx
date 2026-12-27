import type { ReactNode } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { getSwatchByIndex } from '../types/feed';

interface SectionLoadingStateProps {
  variant?: 'articles' | 'cards' | 'compact';
  count?: number;
  label?: string;
}

export function SectionLoadingState({
  variant = 'cards',
  count = 3,
  label = 'Caricamento in corso…',
}: SectionLoadingStateProps) {
  if (variant === 'compact') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 px-4 py-3.5 flex items-center gap-2.5 text-xs font-medium text-pal-muted dark:text-pal-lilac"
      >
        <Loader2 className="w-4 h-4 animate-spin text-pal-royal dark:text-pal-lilac shrink-0" />
        <span>{label}</span>
      </div>
    );
  }

  return (
    <div role="status" aria-live="polite" aria-label={label} className="space-y-4">
      <div
        className={
          variant === 'articles'
            ? 'space-y-4'
            : 'grid grid-cols-1 gap-4'
        }
      >
        {Array.from({ length: count }).map((_, n) => (
          <div
            key={n}
            className={`rounded-2xl border overflow-hidden animate-pulse ${
              variant === 'articles'
                ? getSwatchByIndex(n).cardClass
                : 'bg-white dark:bg-pal-dark-card border-pal-lilac/70 dark:border-pal-amethyst/22'
            }`}
          >
            {variant === 'articles' ? (
              <>
                <div className="bg-pal-lilac/35 dark:bg-pal-deep aspect-[16/9]" />
                <div className="space-y-2.5 p-5">
                  <div className="h-3 w-36 rounded bg-pal-lilac/55 dark:bg-pal-amethyst/25" />
                  <div className="h-5 w-11/12 rounded bg-pal-lilac/55 dark:bg-pal-amethyst/25" />
                  <div className="h-5 w-2/3 rounded bg-pal-lilac/40 dark:bg-pal-amethyst/20" />
                </div>
              </>
            ) : (
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-pal-lilac/40 dark:bg-pal-amethyst/20 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-28 rounded bg-pal-lilac/45 dark:bg-pal-amethyst/20" />
                    <div className="h-4 w-5/6 rounded bg-pal-lilac/55 dark:bg-pal-amethyst/25" />
                  </div>
                </div>
                <div className="h-3.5 w-2/3 rounded bg-pal-lilac/35 dark:bg-pal-amethyst/18" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

interface SectionEmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
  actionLoading?: boolean;
  secondaryAction?: ReactNode;
}

export function SectionEmptyState({
  title,
  description,
  actionLabel,
  onAction,
  actionDisabled = false,
  actionLoading = false,
  secondaryAction,
}: SectionEmptyStateProps) {
  return (
    <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/28 p-8 sm:p-10 text-center space-y-2.5">
      <h2 className="font-editorial text-lg sm:text-xl font-semibold text-pal-deep dark:text-pal-mist">
        {title}
      </h2>
      <p className="text-xs sm:text-sm text-pal-muted dark:text-pal-lilac max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {(actionLabel || secondaryAction) && (
        <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              disabled={actionDisabled || actionLoading}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac disabled:opacity-50 text-xs font-semibold text-pal-mist dark:text-pal-dark-bg transition-colors"
            >
              {actionLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{actionLabel}</span>
            </button>
          )}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

interface SectionErrorBannerProps {
  message: string;
  detail?: string;
  onRetry?: () => void;
  retryLabel?: string;
  retryDisabled?: boolean;
  retryLoading?: boolean;
}

export function SectionErrorBanner({
  message,
  detail,
  onRetry,
  retryLabel = 'Riprova',
  retryDisabled = false,
  retryLoading = false,
}: SectionErrorBannerProps) {
  return (
    <div
      role="alert"
      className="rounded-2xl bg-pal-royal/10 dark:bg-pal-amethyst/18 border border-pal-royal/35 dark:border-pal-lilac/35 p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <AlertCircle
          className="w-4 h-4 mt-0.5 text-pal-royal dark:text-pal-lilac shrink-0"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs sm:text-sm font-medium leading-relaxed text-pal-deep dark:text-pal-mist">
            {message}
          </p>
          {detail && (
            <p className="text-[11px] leading-relaxed text-pal-muted dark:text-pal-lilac">
              {detail}
            </p>
          )}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retryDisabled || retryLoading}
          className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-lilac dark:hover:bg-pal-mist disabled:opacity-50 text-pal-mist dark:text-pal-dark-bg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
        >
          {retryLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
          <span>{retryLabel}</span>
        </button>
      )}
    </div>
  );
}
