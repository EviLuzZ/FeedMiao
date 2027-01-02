import {getBookImportDiagnostics,bookFailureReasons,type BookFailureReason} from '../lib/miaoBookImport';
import {LocalBugLogPanel} from './LocalBugLogPanel';
import {ArrowLeft,ShieldCheck} from 'lucide-react';
import {ContributionConsent} from './ContributionConsent';
const bookErrorLabels:Record<BookFailureReason,string>={
 unsupported:'Formato non supportato',empty:'File vuoto',size_limit:'File troppo grande',library_limit:'Limite biblioteca',pdf_page_limit:'PDF oltre 300 pagine',pdf_password:'PDF protetto da password',pdf_invalid:'PDF non leggibile',epub_limit:'EPUB oltre i limiti del lettore',epub_unreadable:'EPUB senza testo leggibile',epub_invalid:'EPUB non valido',text_invalid:'Testo non valido',file_read:'Lettura file non riuscita',storage:'Archivio locale non disponibile',folder_access:'Cartella non accessibile',unknown:'Errore non classificato'
};
export function DiagnosticsView({onBack}:{onBack:()=>void}){
  const books=getBookImportDiagnostics();
  return <section className="max-w-2xl mx-auto space-y-4 pb-6">
    <header className="flex items-center gap-2"><button type="button" className="w-12 h-12 shrink-0 -ml-2.5 flex items-center justify-center rounded-xl" onClick={onBack} aria-label="Torna indietro"><ArrowLeft className="w-5 h-5"/></button><h1 className="font-editorial text-[26px] font-semibold tracking-tight">Diagnostica</h1></header>
    <div className="rounded-2xl p-4 bg-pal-lilac/30 dark:bg-pal-amethyst/10 flex items-start gap-3"><ShieldCheck className="w-6 h-6 shrink-0 text-pal-royal dark:text-pal-amethyst"/><div><h2 className="font-semibold">Aiutaci a migliorare FeedMiao</h2><p className="text-sm mt-1 text-pal-muted dark:text-pal-lilac">Se vuoi contribuire, l’app invierà automaticamente i dati tecnici necessari agli sviluppatori. La scelta è sempre revocabile.</p></div></div>
    <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08]"><ContributionConsent embedded/></div>
    <LocalBugLogPanel/>
    {(books.folder||books.files)&&<details className="rounded-2xl p-4 bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/10">
      <summary className="font-semibold cursor-pointer">MiaoBooks · ultima importazione</summary>
      <p className="text-xs text-pal-muted dark:text-pal-lilac mt-2">Dati locali anonimi; non inclusi nei report inviati automaticamente.</p>
      {(['folder','files'] as const).map(slot=>{const report=books[slot];if(!report)return null;return <div key={slot} className="mt-3 space-y-1 text-sm">
        <h3 className="font-medium">{slot==='folder'?'Cartella':'File selezionati'}</h3>
        <p>{report.added} importati · {report.skipped} già presenti</p>
        {!!report.deferred&&<p>{report.deferred} in attesa · limite biblioteca</p>}
        {report.truncated&&<p>Scansione parziale</p>}
        {bookFailureReasons.filter(reason=>report.failures[reason]).map(reason=><p key={reason}>{bookErrorLabels[reason]}: {report.failures[reason]}</p>)}
      </div>;})}
    </details>}
    <p className="text-xs text-pal-muted dark:text-pal-lilac">Per descrivere un problema specifico, usa «Segnala un bug» nella sezione Supporto.</p>
  </section>;
}
