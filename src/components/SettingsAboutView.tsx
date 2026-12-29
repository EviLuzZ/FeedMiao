import type { ReactNode } from 'react';
import {
  ArrowLeft,
} from 'lucide-react';
import { APP_NAME } from '../lib/appInfo';
import { AppIcon } from './FeedMiaoLogo';

interface SettingsAboutViewProps {
  privacySection: ReactNode;
  installedVersion: string;
  onBack: () => void;
}

export function SettingsAboutView({
  privacySection,
  installedVersion,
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
        <h1 className="font-editorial text-[24px] sm:text-[28px] font-semibold leading-tight tracking-tight text-pal-deep dark:text-pal-mist min-w-0 break-words">
          Informazioni e privacy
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

      {privacySection}
    </section>
  );
}
