import {LocalBugLogPanel} from './LocalBugLogPanel';
import {ArrowLeft,ShieldCheck} from 'lucide-react';
import {ContributionConsent} from './ContributionConsent';
export function DiagnosticsView({onBack}:{onBack:()=>void}){
  return <section className="max-w-2xl mx-auto space-y-4 pb-6">
    <header className="flex items-center gap-2"><button type="button" className="w-12 h-12 shrink-0 -ml-2.5 flex items-center justify-center rounded-xl" onClick={onBack} aria-label="Torna indietro"><ArrowLeft className="w-5 h-5"/></button><h1 className="font-editorial text-[26px] font-semibold tracking-tight">Diagnostica</h1></header>
    <div className="rounded-2xl p-4 bg-pal-lilac/30 dark:bg-pal-amethyst/10 flex items-start gap-3"><ShieldCheck className="w-6 h-6 shrink-0 text-pal-royal dark:text-pal-amethyst"/><div><h2 className="font-semibold">Aiutaci a migliorare FeedMiao</h2><p className="text-sm mt-1 text-pal-muted dark:text-pal-lilac">Se vuoi contribuire, l’app invierà automaticamente i dati tecnici necessari agli sviluppatori. La scelta è sempre revocabile.</p></div></div>
    <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08]"><ContributionConsent embedded/></div>
    <LocalBugLogPanel/>
    <p className="text-xs text-pal-muted dark:text-pal-lilac">Per descrivere un problema specifico, usa «Segnala un bug» nella sezione Supporto.</p>
  </section>;
}
