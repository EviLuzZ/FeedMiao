import { useState } from 'react';
import { ShieldCheck, ExternalLink } from 'lucide-react';

interface SettingsPrivacySectionProps {
  trackingEnabled: boolean;
  onToggleTracking: (enabled: boolean) => void;
  readingSessionsCount: number;
  onClearStats: () => void;
}

export function SettingsPrivacySection({trackingEnabled,onToggleTracking,readingSessionsCount,onClearStats}:SettingsPrivacySectionProps) {
  const [confirmStatsReset, setConfirmStatsReset] = useState(false);
  const [statsNotice, setStatsNotice] = useState('');
  const rowClass =
    'w-full px-4 py-3 min-h-[50px] hover:bg-pal-mist/60 dark:hover:bg-white/[0.04] active:bg-pal-mist/85 dark:active:bg-white/[0.06] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pal-royal dark:focus-visible:outline-pal-amethyst';
  return <>
      <div id="reading-tracking" className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">Attività di lettura</h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
          <label className="flex items-center justify-between gap-3 p-4 cursor-pointer">
            <span><span className="block text-sm font-medium">Registra statistiche di lettura</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/80">I dati restano sul dispositivo e, se attiva, nella sincronizzazione del tuo account.</span></span>
            <input type="checkbox" role="switch" checked={trackingEnabled} onChange={e => onToggleTracking(e.target.checked)} aria-label="Registra statistiche di lettura" className="appearance-none w-11 h-6 rounded-full bg-pal-lilac dark:bg-white/20 checked:bg-pal-royal dark:checked:bg-pal-amethyst relative shrink-0 after:content-[''] after:absolute after:top-1 after:left-1 after:w-4 after:h-4 after:bg-white after:rounded-full checked:after:translate-x-5" />
          </label>
          <div className="p-4 border-t border-pal-lilac/40 dark:border-white/10 space-y-2">
            {confirmStatsReset ? <>
              <p className="text-sm">Eliminare le statistiche registrate sul dispositivo e tramite sincronizzazione attiva? Preferiti e articoli non verranno modificati.</p>
              <div className="flex gap-2"><button type="button" className="min-h-[44px] px-3 rounded-xl bg-pal-mist dark:bg-pal-dark-bg text-sm" onClick={()=>setConfirmStatsReset(false)}>Annulla</button><button type="button" className="min-h-[44px] px-3 rounded-xl bg-rose-700 text-white text-sm" onClick={()=>{onClearStats();setConfirmStatsReset(false);setStatsNotice('Statistiche azzerate.');}}>Azzera</button></div>
            </> : <button type="button" disabled={readingSessionsCount===0} onClick={()=>{setStatsNotice('');setConfirmStatsReset(true);}} className="text-sm font-medium text-rose-700 dark:text-rose-400 disabled:opacity-40 min-h-[32px]">Azzera statistiche</button>}
            {statsNotice && <p role="status" className="text-xs text-pal-muted dark:text-pal-lilac">{statsNotice}</p>}
          </div>
        </div>
      </div>

      {/* PRIVACY */}
      <div id="privacy-policy" className="space-y-1.5">
        <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-pal-muted dark:text-pal-lilac/75">
          Privacy
        </h2>
        <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
          <a href="/privacy.html" className={rowClass}>
            <div className="flex items-center gap-3.5 min-w-0">
              <ShieldCheck
                className="w-[19px] h-[19px] text-pal-royal dark:text-pal-amethyst shrink-0"
                strokeWidth={1.8}
              />
              <span className="text-[14.5px] font-medium text-pal-deep dark:text-pal-mist truncate">
                Informativa privacy
              </span>
            </div>
            <ExternalLink className="w-4 h-4 text-pal-royal dark:text-pal-amethyst shrink-0" />
          </a>
        </div>
      </div>
  </>;
}
