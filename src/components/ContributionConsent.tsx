import {useEffect,useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {readContribution,saveContribution,CONTRIBUTION_EVENT,type ContributionPrefs} from '../lib/contributionPrefs';
import {useBackHandler} from '../lib/backNavigation';
import {nativeServices} from '../lib/nativeServices';

export function ContributionConsent({onClose,embedded=false}:{onClose?:()=>void;embedded?:boolean}){
  const [prefs,setPrefs]=useState<ContributionPrefs>(readContribution);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const choose=async(next:ContributionPrefs)=>{
    if(busy)return;setBusy(true);setNotice('');
    const ok=await saveContribution(next);setBusy(false);setPrefs(readContribution());
    if(ok){if(onClose)onClose();else setNotice('Preferenze salvate.');}else setNotice('Impossibile salvare il consenso. Riprova.');
  };
  useEffect(()=>{const update=()=>setPrefs(readContribution());window.addEventListener(CONTRIBUTION_EVENT,update);return()=>window.removeEventListener(CONTRIBUTION_EVENT,update)},[]);
  useBackHandler(!!onClose,126,()=>{void choose({...prefs,crashes:false,weekly:false});return true;});
  const controls=<div className="space-y-3">
    {!embedded&&<div className="flex gap-2 items-center"><ShieldCheck className="w-6 h-6 text-pal-royal dark:text-pal-amethyst"/><h2 className="font-semibold text-lg">Aiutaci a migliorare FeedMiao</h2></div>}
    <p className="text-sm text-pal-muted dark:text-pal-lilac">È facoltativo. Non cambia le funzioni dell’app. Puoi inviare un report manuale anche se rifiuti.</p>
    {nativeServices()&&<label className="flex gap-3 items-start p-3 rounded-xl border border-pal-lilac/60"><input type="checkbox" checked={prefs.crashes} disabled={busy} onChange={e=>setPrefs({...prefs,crashes:e.target.checked})}/><span><strong className="block text-sm">Invia errori e arresti anomali</strong><span className="text-xs text-pal-muted dark:text-pal-lilac">Crashlytics riceve informazioni tecniche del dispositivo e sugli errori al riavvio.</span></span></label>}
    <label className="flex gap-3 items-start p-3 rounded-xl border border-pal-lilac/60"><input type="checkbox" checked={prefs.weekly} disabled={busy} onChange={e=>setPrefs({...prefs,weekly:e.target.checked})}/><span><strong className="block text-sm">Invia diagnostica periodica</strong><span className="text-xs text-pal-muted dark:text-pal-lilac">Circa una volta alla settimana, quando usi l’app: il report diagnostico completo (rete, memoria, cache, fluidità, aggiornamenti, batteria, sincronizzazione ed errori classificati). Non include articoli, URL, email o messaggi dei log.</span></span></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={prefs.wifiOnly} disabled={busy||!prefs.weekly} onChange={e=>setPrefs({...prefs,wifiOnly:e.target.checked})}/> Solo su Wi-Fi (diagnostica periodica)</label>
    <p className="text-xs text-pal-muted dark:text-pal-lilac">Le segnalazioni sono ricevute dal progetto Firebase di FeedMiao. <a href="/privacy.html" className="underline">Informativa privacy</a>.</p>
    <div className="flex gap-2"><button type="button" disabled={busy} onClick={()=>void choose({...prefs,crashes:false,weekly:false})} className="flex-1 min-h-11 rounded-xl border border-pal-lilac/60 text-sm font-medium">{onClose?'No, grazie':'Disattiva tutto'}</button><button type="button" disabled={busy} onClick={()=>void choose(prefs)} className="flex-1 min-h-11 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm">{busy?'Salvataggio…':'Salva scelta'}</button></div>
    {notice&&<p role="status" className="text-xs">{notice}</p>}
  </div>;
  return onClose?<div className="fixed inset-0 z-[81] bg-black/45 flex items-center justify-center p-4" data-no-pull-refresh><section role="dialog" aria-modal="true" aria-label="Contributo facoltativo" className="w-full max-w-[420px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card p-5">{controls}</section></div>:<section className={embedded?'p-4':'rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 p-4'}>{controls}</section>;
}
