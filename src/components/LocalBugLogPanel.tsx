import {useEffect,useState} from 'react';
import {Activity,Copy,Download,RefreshCw,Trash2} from 'lucide-react';
import {clearErrorLogs,subscribeErrorStore} from '../lib/errorLogger';
import {formatLocalBugLog,readNativeCrashEntries,type NativeCrashEntry} from '../lib/localBugLog';
import {copyToClipboard} from '../lib/testerFeedback';
import {saveExport} from '../lib/saveExport';
import {nativeServices} from '../lib/nativeServices';
export function LocalBugLogPanel(){
 const [native,setNative]=useState<NativeCrashEntry[]>([]),[available,setAvailable]=useState(false),[revision,setRevision]=useState(0),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[open,setOpen]=useState(false),[confirmClear,setConfirmClear]=useState(false);
 const text=formatLocalBugLog(native);
 useEffect(()=>subscribeErrorStore(()=>setRevision(v=>v+1)),[]);
 useEffect(()=>{if(!open)return;let active=true;setBusy(true);void readNativeCrashEntries().then(r=>{if(active){setNative(r.entries);setAvailable(r.available);setBusy(false);}});return()=>{active=false;};},[open,revision]);
 async function clear(){try{const p=nativeServices();if(p?.clearLocalCrashLog)await p.clearLocalCrashLog();clearErrorLogs();setNative([]);setConfirmClear(false);setNotice('Log locali cancellati; i contatori di rete della sessione restano disponibili.');}catch{setNotice('Cancellazione non riuscita. Riprova.');}}
 return <div className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-4 space-y-3">
  <header className="flex items-center gap-2"><Activity className="w-5 h-5 text-pal-royal dark:text-pal-amethyst shrink-0"/><h2 className="font-semibold flex-1">Log tecnico locale</h2><button type="button" className="min-h-11 text-sm font-semibold text-pal-royal dark:text-pal-amethyst" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Nascondi':'Visualizza'}</button></header>
  <p className="text-xs text-pal-muted dark:text-pal-lilac">Errori dell’app e arresti Android, senza testo dei libri, URL, credenziali o dati dell’account. Non vengono allegati automaticamente alle segnalazioni.</p>
  {open&&<><div className="flex items-center justify-between gap-2 text-xs text-pal-muted dark:text-pal-lilac"><span>{busy?'Caricamento…':available?'Arresti Android disponibili dal sistema':'Informazioni native non disponibili'}</span><button type="button" disabled={busy} className="min-h-10 inline-flex items-center gap-1" onClick={()=>setRevision(v=>v+1)}><RefreshCw size={15}/> Aggiorna</button></div><pre tabIndex={0} aria-label="Anteprima log tecnico" className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-pal-mist dark:bg-pal-dark-bg p-3 text-[11px] select-text">{text}</pre>
  <div className="grid grid-cols-2 gap-2"><button type="button" disabled={busy} className="min-h-11 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm flex items-center justify-center gap-2" onClick={async()=>setNotice(await copyToClipboard(text)?'Log copiato.':'Copia non riuscita: seleziona il testo dell’anteprima.')}><Copy size={17}/> Copia log</button><button type="button" disabled={busy} className="min-h-11 rounded-xl border border-pal-lilac/70 dark:border-white/10 font-semibold text-sm flex items-center justify-center gap-2" onClick={async()=>setNotice((await saveExport('feedmiao-log-'+new Date().toISOString().slice(0,10)+'.txt',text,'text/plain')).message)}><Download size={17}/> Salva .txt</button></div>
  {confirmClear?<div className="flex items-center gap-3 text-sm"><span className="flex-1">Cancellare i log locali?</span><button type="button" onClick={()=>setConfirmClear(false)}>Annulla</button><button type="button" className="text-rose-600 dark:text-rose-300 font-semibold" onClick={()=>void clear()}>Conferma</button></div>:<button type="button" className="inline-flex items-center gap-2 min-h-10 text-sm text-pal-muted dark:text-pal-lilac" disabled={busy} onClick={()=>setConfirmClear(true)}><Trash2 size={16}/> Cancella log</button>}
  {notice&&<p role="status" className="text-xs text-pal-muted dark:text-pal-lilac">{notice}</p>}</>}
 </div>;
}
