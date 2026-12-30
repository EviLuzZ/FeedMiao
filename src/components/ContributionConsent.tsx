import {useEffect,useRef,useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {readContribution,saveContribution,canReportCrashes,CONTRIBUTION_EVENT,type ContributionPrefs} from '../lib/contributionPrefs';
import {useBackHandler} from '../lib/backNavigation';

export function ContributionConsent({onClose,embedded=false,finishLabel,onFinished,onboarding=false}:{onClose?:()=>void;embedded?:boolean;finishLabel?:string;onFinished?:()=>void;onboarding?:boolean}){
  const [prefs,setPrefs]=useState<ContributionPrefs>(readContribution);
  const [custom,setCustom]=useState(false);
  const crashesAvailable=canReportCrashes();
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const saving=useRef(false);
  const choose=async(next:ContributionPrefs)=>{
    if(saving.current)return;saving.current=true;setBusy(true);setNotice('');
    const ok=await saveContribution(next);saving.current=false;setBusy(false);if(ok)setPrefs(readContribution());else setPrefs(next);
    if(ok||(!next.crashes&&!next.weekly&&(onboarding||onClose))){if(onFinished)onFinished();else if(onClose)onClose();else setNotice('Preferenze salvate.');}else setNotice('Non è stato possibile applicare tutte le scelte. Controlla le opzioni, riprova oppure continua senza diagnostica.');
  };
  useEffect(()=>{const update=()=>{if(!saving.current)setPrefs(readContribution());};window.addEventListener(CONTRIBUTION_EVENT,update);return()=>window.removeEventListener(CONTRIBUTION_EVENT,update)},[]);
  useBackHandler(!!onClose,126,()=>{void choose({...prefs,crashes:false,weekly:false});return true;});
  const controls=<div className="space-y-3">
    {!embedded&&<div className="flex gap-2 items-center"><ShieldCheck className="w-6 h-6 text-pal-royal dark:text-pal-amethyst"/><h2 className="font-semibold text-lg">Aiutaci a migliorare FeedMiao</h2></div>}
    <p className="text-sm text-pal-muted dark:text-pal-lilac">È facoltativo. Non cambia le funzioni dell’app. Puoi sempre segnalare un bug anche se rifiuti.</p>
    {onboarding&&<p className="text-sm">Con il tuo consenso puoi inviare un report tecnico settimanale{crashesAvailable?' e segnalazioni di arresti anomali':''}. Solo su Wi-Fi per impostazione iniziale. Puoi cambiare scelta in Opzioni.</p>}
    {onboarding&&!custom&&<button type="button" className="min-h-11 text-sm text-pal-royal dark:text-pal-amethyst underline" onClick={()=>setCustom(true)}>Personalizza cosa inviare</button>}
    {(!onboarding||custom)&&<>
    {crashesAvailable&&<label className="flex gap-3 items-start p-3 rounded-xl border border-pal-lilac/60"><input type="checkbox" checked={prefs.crashes} disabled={busy} onChange={e=>setPrefs({...prefs,crashes:e.target.checked})}/><span><strong className="block text-sm">Invia errori e arresti anomali</strong><span className="text-xs text-pal-muted dark:text-pal-lilac">Crashlytics riceve informazioni tecniche del dispositivo e sugli errori al riavvio.</span></span></label>}
    <label className="flex gap-3 items-start p-3 rounded-xl border border-pal-lilac/60"><input type="checkbox" checked={prefs.weekly} disabled={busy} onChange={e=>setPrefs({...prefs,weekly:e.target.checked})}/><span><strong className="block text-sm">Invia diagnostica periodica</strong><span className="text-xs text-pal-muted dark:text-pal-lilac">Report tecnico settimanale durante l’uso. Non contiene articoli, URL, email o testi dei log.</span></span></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={prefs.wifiOnly} disabled={busy||!prefs.weekly} onChange={e=>setPrefs({...prefs,wifiOnly:e.target.checked})}/> Solo su Wi-Fi (diagnostica periodica)</label>
    </>}
    {!crashesAvailable&&<p className="text-xs text-pal-muted dark:text-pal-lilac">Gli arresti anomali tramite Crashlytics non sono disponibili in questa build; la diagnostica periodica resta indipendente.</p>}
    <p className="text-xs text-pal-muted dark:text-pal-lilac">Le segnalazioni sono ricevute dal progetto Firebase di FeedMiao. <a href="/privacy.html" className="underline">Informativa privacy</a>.</p>
    <div className="flex gap-2"><button type="button" disabled={busy} onClick={()=>void choose({...prefs,crashes:false,weekly:false})} className="flex-1 min-h-11 rounded-xl border border-pal-lilac/60 text-sm font-medium">{onClose||onboarding?'No, grazie':'Disattiva tutto'}</button><button type="button" disabled={busy} onClick={()=>void choose(onboarding&&!custom?{...prefs,crashes:crashesAvailable,weekly:true,wifiOnly:true}:prefs)} className="flex-1 min-h-11 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm">{busy?'Salvataggio…':onboarding&&!custom?'Attiva diagnostica':finishLabel??'Salva scelta'}</button></div>
    {notice&&<p role="status" className="text-xs">{notice}</p>}
  </div>;
  return onClose?<div className="fixed inset-0 z-[81] bg-black/45 flex items-center justify-center p-4" data-no-pull-refresh><section role="dialog" aria-modal="true" aria-label="Contributo facoltativo" className="w-full max-w-[420px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card p-5">{controls}</section></div>:<section className={embedded?'p-4':'rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 p-4'}>{controls}</section>;
}
