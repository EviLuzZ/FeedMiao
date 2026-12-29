import type { ReactNode } from 'react';
import {
  Activity,
  ArrowLeft,
  Bug,
  ChevronRight,
} from 'lucide-react';
import { APP_NAME } from '../lib/appInfo';
import { AppIcon } from './FeedMiaoLogo';

interface SettingsAboutViewProps {
  privacySection: ReactNode;
  installedVersion: string;
  recordedErrorCount: number;
  onOpenBugReport: () => void;
  onOpenDiagnostics: () => void;
  onBack: () => void;
}

export function SettingsAboutView({
  privacySection,
  installedVersion,
  recordedErrorCount,
  onOpenBugReport,
  onOpenDiagnostics,
  onBack,
}: SettingsAboutViewProps) {

  return (
    <section className="max-w-2xl mx-auto space-y-5 pb-6">
      <header className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="Torna alle opzioni"
          className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] -ml-2.5 rounded-xl text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
        >
          <ArrowLeft className="w-5 h-5" strokeWidth={2} />
        </button>
        <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist truncate">
          Informazioni e assistenza
        </h1>
      </header>

      {/* Identità */}
      <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 flex items-center gap-3.5">
        <AppIcon
          width={44}
          height={44}
          className="h-11 w-11 shrink-0 select-none"
        />
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 className="font-editorial text-base font-semibold text-pal-deep dark:text-pal-mist">
              {APP_NAME}
            </h2>
            <span className="font-mono tabular-nums text-xs text-pal-muted dark:text-pal-lilac/80">
              v{installedVersion}
            </span>
          </div>
          <p className="mt-0.5 text-xs leading-relaxed text-pal-muted dark:text-pal-lilac/85">
            Lettore per RSS, Telegram, YouTube e prezzi Amazon, senza pubblicità né algoritmi.
          </p>
        </div>
      </div>

      {/* SUPPORTO */}
      <div className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Supporto
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden">
          <button type="button" onClick={onOpenDiagnostics} className="w-full px-4 py-3 min-h-[50px] flex items-center justify-between gap-3 text-left hover:bg-pal-mist/60 dark:hover:bg-white/[0.04]">
            <span className="flex items-center gap-3.5 min-w-0"><Activity className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0" strokeWidth={1.8}/><span className="text-[14.5px] font-medium">Diagnostica e feedback</span></span>
            <ChevronRight className="w-4 h-4 shrink-0 text-pal-subtle dark:text-pal-lilac/65"/>
          </button>
          <button
            type="button"
            onClick={onOpenBugReport}
            className="w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <Bug
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist leading-snug truncate">
                Segnalazione bug e registro errori
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {recordedErrorCount > 0 && (
                <span className="text-[13px] font-mono tabular-nums text-pal-muted dark:text-pal-lilac/80">
                  {recordedErrorCount}
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-pal-subtle dark:text-pal-lilac/65" />
            </div>
          </button>
        </div>
      </div>

      {privacySection}
    </section>
  );
}
