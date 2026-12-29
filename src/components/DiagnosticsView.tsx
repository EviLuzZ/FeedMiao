import { useState, type ReactNode } from 'react';
import { ArrowLeft, Download, RefreshCw, Mail, FlaskConical } from 'lucide-react';
import {collectDiagnosticReport,exportDiagnosticReport,type DiagnosticContext,type DiagnosticReport} from '../lib/diagnostics';
import {getUpdateChannel} from '../lib/updateChannel';
import {LocalErrorLogView} from './LocalErrorLogView';
import {buildFeedbackDraft,diagnosticFilename,FEEDBACK_EMAIL,FEEDBACK_KINDS,openFeedbackDraft,readTesterDeviceInfo,type FeedbackKind} from '../lib/testerFeedback';
import {formatItalianDateTime} from '../lib/performancePrefs';
import {formatBytesIt} from '../lib/appUpdater';
import type {RefreshPlatform} from '../lib/diagnosticCounters';

const CARD='rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/40 dark:divide-white/[0.07] overflow-hidden';
const MUTED='text-xs text-pal-muted dark:text-pal-lilac/85';
const labels:Record<RefreshPlatform,string>={rss:'RSS',telegram:'Telegram',youtube:'YouTube',amazon:'Amazon · ultimo controllo'};
const cloudLabels={signed_out:'Non connesso',unverified_email:'Email da verificare',connecting:'Connessione',syncing:'Sincronizzazione',synced:'Sincronizzato',error:'Errore',unavailable:'Non disponibile'};
const bgLabels={ok:'Completato',partial:'Parziale',error:'Non riuscito',interrupted:'Interrotto',running:'In corso',no_work:'Nessun lavoro',never:'Mai eseguito',skipped_battery_saver:'Risparmio energetico',skipped_network:'In attesa di Wi-Fi',skipped_notifications:'Notifiche bloccate'};
function formatDuration(ms:number|null){return ms===null?'—':ms<1000?ms+' ms':(ms/1000).toLocaleString('it-IT',{maximumFractionDigits:1})+' s';}
function size(bytes:number|null){return bytes===null?'Non disponibile':formatBytesIt(bytes);}
function bool(value:boolean|null){return value===null?'Non disponibile':value?'Sì':'No';}
function Group({title,children}:{title:string;children:ReactNode}){
  return <section className="space-y-1.5"><h2 className="px-1 text-[11px] font-semibold uppercase tracking-wide text-pal-muted dark:text-pal-lilac/75">{title}</h2><div className={CARD}>{children}</div></section>;
}
function Metric({label,value,detail}:{label:string;value:ReactNode;detail?:string}){
  return <div className="px-4 py-3 min-h-[48px] flex justify-between items-center gap-3"><div className="min-w-0"><span className="block text-sm font-medium">{label}</span>{detail&&<span className={`block mt-0.5 ${MUTED}`}>{detail}</span>}</div><span className="text-sm text-right tabular-nums text-pal-royal dark:text-pal-amethyst font-semibold max-w-[48%] break-words">{value}</span></div>;
}

export function DiagnosticsView({context,onBack}:{context:DiagnosticContext;onBack:()=>void}){
  const [report,setReport]=useState(()=>collectDiagnosticReport(context));
  const [notice,setNotice]=useState('');
  const [preview,setPreview]=useState<DiagnosticReport|null>(null);
  const [feedbackKind,setFeedbackKind]=useState<FeedbackKind>('Diagnostica');
  const [description,setDescription]=useState('');
  const [device,setDevice]=useState<ReturnType<typeof readTesterDeviceInfo>>(null);
  const [includeDevice,setIncludeDevice]=useState(true);
  const [includeReport,setIncludeReport]=useState(true);
  const [approved,setApproved]=useState(false);
  const isBeta=getUpdateChannel()==='beta';
  const review=()=>{const fresh=collectDiagnosticReport(context);setReport(fresh);setPreview(fresh);setDevice(readTesterDeviceInfo());setApproved(false);setNotice('');};
  const reviewedPayload=preview?{...preview,...(includeDevice&&device?{device}: {})}:null;
  const reviewedJson=reviewedPayload?JSON.stringify(reviewedPayload,null,2):'';
  const compose=()=>{
    if(!preview||!approved)return;
    const draft=buildFeedbackDraft(feedbackKind,description,preview.appVersion);
    if(!includeReport)draft.body=draft.body.replace('Se disponibile, il report tecnico è allegato.','Nessun report tecnico allegato.');
    const result=openFeedbackDraft(draft,includeReport?diagnosticFilename(preview.capturedAt):'',includeReport?reviewedJson:'');
    setNotice(result==='native'?'Scegli l’app email e conferma l’invio nella bozza. Nessun messaggio è stato inviato da FeedMiao.':result==='manual'?(includeReport?'Bozza email aperta. Scarica il JSON esaminato e allegalo manualmente prima di inviare.':'Bozza email aperta: controlla il destinatario prima di inviare.'):'Impossibile aprire la bozza. Riprova o esporta il report.');
  };
  const downloadReviewed=()=>{
    if(!preview||!reviewedPayload)return;
    try{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([reviewedJson],{type:'application/json'}));a.href=url;a.download=diagnosticFilename(preview.capturedAt);document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),2000);setNotice('JSON pronto da allegare alla bozza email.');}catch{setNotice('Impossibile scaricare il JSON.');}
  };
  const n=report.counters.network;
  const update=()=>{setReport(collectDiagnosticReport(context));setNotice('Rilevazione aggiornata.');};
  const exportNow=()=>{const fresh=collectDiagnosticReport(context);setReport(fresh);setNotice(exportDiagnosticReport(fresh)?'Report pronto per il salvataggio o la condivisione.':'Impossibile esportare il report. Riprova.');};
  return <section className="max-w-2xl mx-auto space-y-4 pb-6">
    <header className="flex items-center gap-2"><button type="button" className="w-12 h-12 shrink-0 -ml-2.5 flex items-center justify-center rounded-xl" onClick={onBack} aria-label="Torna agli aggiornamenti app"><ArrowLeft className="w-5 h-5"/></button><h1 className="font-editorial text-[26px] font-semibold tracking-tight flex-1">Diagnostica</h1><button type="button" onClick={update} aria-label="Aggiorna rilevazione" className="w-11 h-11 flex items-center justify-center rounded-xl text-pal-royal dark:text-pal-amethyst"><RefreshCw className="w-5 h-5"/></button></header>
    {isBeta&&<div className="rounded-xl bg-pal-lilac/30 dark:bg-pal-amethyst/15 p-3 flex items-center gap-2 text-sm"><FlaskConical className="w-5 h-5 shrink-0 text-pal-royal dark:text-pal-amethyst"/> Programma beta tester attivo</div>}
    <p className={MUTED}>Rilevazione locale · {formatItalianDateTime(report.capturedAt)} · v{report.appVersion}</p>
    <Group title="Aggiornamento delle fonti">
      {(Object.keys(labels) as RefreshPlatform[]).map(id=>{const data=report.counters.refresh[id],last=data.last;
        return <Metric key={id} label={labels[id]} value={data.active?'In corso':last?formatDuration(last.durationMs):'—'} detail={last?last.cancelled?'Ultimo tentativo annullato':`${last.ok} riusciti · ${last.failed} non riusciti · ${formatItalianDateTime(last.at)}`:`${report.sources[id]} attivi · Nessuna misurazione in questa sessione`}/>;
      })}
      <Metric label="Ultimo aggiornamento RSS" value={formatItalianDateTime(report.refresh.lastRssSync)}/>
      <Metric label="Aggiornamento automatico" value={report.refresh.foregroundMinutes?`Ogni ${report.refresh.foregroundMinutes} min`:'Manuale'}/>
    </Group>
    <Group title="Rete · sessione corrente">
      <Metric label="Richieste di contenuti" value={n.native.started+n.http.started} detail="Bridge nativo e API RSS, Telegram, Amazon; YouTube via RSS"/>
      <Metric label="Non riuscite" value={n.native.failed+n.http.failed} detail="Errori del trasporto o risposta HTTP non valida"/>
      <Metric label="In corso" value={n.native.active+n.http.active}/>
      <Metric label="Annullate" value={n.native.cancelled+n.http.cancelled}/>
      <Metric label="Operazioni condivise" value={report.counters.sharedJoins} detail="Richieste logiche riutilizzate, non una stima del traffico risparmiato"/>
      <Metric label="Richieste rinviate (backoff)" value={report.counters.backoffSkips} detail="Nessuna nuova chiamata di rete durante la pausa"/>
      <Metric label="Risposte 304 riutilizzate" value={report.counters.conditionalReuses} detail="Contenuti confermati senza scaricarli di nuovo"/>
      <Metric label="Connessione" value={report.connection.online?({wifi:'Wi-Fi',ethernet:'Ethernet',cellular:'Rete mobile',unknown:'Attiva',offline:'Offline'}[report.connection.transport]??'Attiva'):'Offline'}/>
    </Group>
    <Group title="Memoria e cache">
      <Metric label="RAM processo Android (PSS)" value={size(report.memory.appProcessPssBytes)} detail="Non include processi separati del WebView"/>
      {report.memory.samples.appProcessPssBytes&&<Metric label="RAM PSS · min / media / max" value={[report.memory.samples.appProcessPssBytes.min,report.memory.samples.appProcessPssBytes.mean,report.memory.samples.appProcessPssBytes.max].map(size).join(" / ")} detail={report.memory.samples.appProcessPssBytes.count+" rilevazioni su richiesta"}/>}
      <Metric label="Heap Java" value={size(report.memory.javaHeapUsedBytes)}/>
      <Metric label="Heap nativo allocato" value={size(report.memory.nativeHeapAllocatedBytes)} detail="Processo app; non comprende il renderer separato"/>
      <Metric label="Heap JavaScript" value={size(report.memory.jsHeapUsedBytes)} detail="Stima del browser, se disponibile"/>
      <Metric label="Cache temporanea locale" value={size(report.cache.temporaryLocalEstimateBytes)} detail="Stima; cache WebView nativa non misurata"/>
      <Metric label="Cache temporanea in memoria" value={size(Object.values(report.cache.memoryEstimate).reduce((sum,c)=>sum+c.estimatedBytes,0))} detail="Budget stimato, non RAM misurata"/>
      <Metric label="Cache in memoria · riutilizzi" value={Object.values(report.cache.memoryEstimate).reduce((sum,c)=>sum+c.hits,0)} detail="Accessi riusciti ai cache temporanei"/>
      <Metric label="Cache feed · bypass forzati" value={report.counters.forcedCacheBypasses}/>
      <Metric label="Archivio offline" value={size(report.cache.offlineArchiveEstimateBytes)}/>
      <Metric label="Salvati e annotazioni" value={size(report.cache.savedEstimateBytes)}/>
    </Group>
    <Group title="Immagini · sessione corrente">
      <Metric label="Copertine caricate" value={report.counters.images.totals.loaded}/>
      <Metric label="Metadati richiesti" value={report.counters.images.totals.metadataRequest} detail="Ricerche effettivamente avviate da FeedMiao (API o bridge)"/>
      <Metric label="Metadati riutilizzati dalla cache" value={report.counters.images.totals.metadataCacheHit}/>
      <Metric label="Ricerche condivise" value={report.counters.images.totals.metadataShared}/>
      <Metric label="Tentativi immagine rinviati" value={report.counters.images.totals.imageCooldown} detail="Decisioni del client dopo un errore; non una stima del traffico"/>
      <Metric label="Ricerche rinviate" value={report.counters.images.totals.budgetSkipped+report.counters.images.totals.offlineSkipped} detail="Limite di richieste automatiche o connessione assente"/>
      <Metric label="Copertine recuperate" value={report.counters.images.totals.recovered}/>
    </Group>
    <Group title="Fluidità e avvio">
      <Metric label="Frame Oggi (media)" value={formatDuration(report.rendering.todayScroll.meanFrameMs)} detail={report.rendering.todayScroll.sampledFrames+' frame campionati durante lo scroll'}/>
      <Metric label="Frame oltre 32 ms" value={report.rendering.todayScroll.slowFrames}/>
      <Metric label="Primo contenuto WebView" value={formatDuration(report.rendering.firstContentfulPaintMs)} detail="Non equivale al tempo totale di avvio Android"/>
    </Group>
    <Group title="Servizi in background">
      <Metric label="Cicli automatici in primo piano" value={report.counters.scheduledWork.news} detail="Eventi della sessione, non consumo batteria"/>
      <Metric label="Controlli Amazon pianificati" value={report.counters.scheduledWork.amazon}/>
      <Metric label="Riprese dopo riconnessione" value={report.counters.scheduledWork.reconnect}/>
      <Metric label="Tentativi digest programmato" value={report.counters.scheduledWork.digest}/>
      <Metric label="Controllo ad app chiusa" value={report.refresh.backgroundEnabled===false?'Disattivo':!report.background.available?'Non disponibile':report.background.scheduled?'Pianificato':'Non pianificato'}/>
      <Metric label="Ultimo ciclo" value={report.background.available?bgLabels[report.background.status]:'Non disponibile'} detail={report.background.available?formatItalianDateTime(report.background.lastRunAt):undefined}/>
      {report.background.reason&&<Metric label="Motivo interruzione" value={report.background.reason==='foreground_resumed'?'App tornata in primo piano':report.background.reason==='process_ended'?'Processo terminato':report.background.reason.replace('android_stop','Stop Android')}/>}
      {report.background.durationMs!==null&&<Metric label="Durata ultimo ciclo" value={formatDuration(report.background.durationMs)} detail={`${report.background.successfulChecks??'—'} riusciti · ${report.background.failedChecks??'—'} non riusciti`}/>}
      <Metric label="Ultima risposta riuscita" value={report.background.available?formatItalianDateTime(report.background.lastSuccessAt):'—'}/>
      <Metric label="Restrizioni Android" value={bool(report.background.restricted)}/>
      <Metric label="Risparmio energetico" value={bool(report.background.powerSaver)}/>
      <Metric label="Notifiche consentite" value={bool(report.background.notificationsAllowed)}/>
    </Group>
    <Group title="Sincronizzazione e assistenza">
      <Metric label="Cloud" value={cloudLabels[report.cloud.status]} detail={`Ultima sincronizzazione: ${formatItalianDateTime(report.cloud.lastSyncAt)}`}/>
      <Metric label="Errori nel registro locale" value={report.recordedErrorCount}/>
      <Metric label="Errori tecnici recenti" value={report.recentRequestErrors.length} detail={report.recentRequestErrors.slice(0,5).map(e=>e.kind+': '+(e.httpStatus?'HTTP '+e.httpStatus:e.category)).join(' · ')||'Nessuno in questa sessione'}/>
    </Group>
    <p className={MUTED}>I contatori di rete e i tempi si azzerano al riavvio del processo. Non misurano il traffico delle immagini, Firebase o il consumo effettivo della batteria.</p>
    <LocalErrorLogView/>
    <Group title="Invia feedback">
      <button type="button" onClick={review} className="w-full px-4 py-3 min-h-[48px] flex items-center gap-3 text-left hover:bg-pal-mist dark:hover:bg-white/[0.05]"><Mail className="w-5 h-5 shrink-0 text-pal-royal dark:text-pal-amethyst"/><span className="flex-1"><span className="block text-sm font-semibold">Invia report via email</span><span className={MUTED}>Esamina i dati e scrivi un messaggio allo sviluppatore</span></span></button>
      {preview&&<div className="p-4 space-y-3">
        <p className={MUTED}>Destinatario: <strong>{FEEDBACK_EMAIL}</strong></p>
        <label className="block text-sm font-medium">Tipo di feedback
          <select aria-label="Tipo di feedback" value={feedbackKind} onChange={e=>{setFeedbackKind(e.target.value as FeedbackKind);setApproved(false);}} className="block w-full mt-1 min-h-[44px] rounded-xl border border-pal-lilac/70 bg-transparent p-2 text-sm">{FEEDBACK_KINDS.filter(k=>k!=='Segnalazione bug').map(k=><option key={k}>{k}</option>)}</select>
        </label>
        <label className="block text-sm font-medium">Descrizione (facoltativa)
          <textarea maxLength={2000} rows={4} value={description} onChange={e=>{setDescription(e.target.value);setApproved(false);}} placeholder="Cosa è successo o cosa vorresti migliorare?" className="block w-full p-3 mt-1 rounded-xl border border-pal-lilac/70 bg-transparent text-sm"/>
        </label>
        <p className={MUTED}>Non inserire password o dati personali. Se vuoi, aggiungi uno screenshot dalla tua app email.</p>
        <label className="flex gap-2 items-center min-h-[44px] text-sm"><input type="checkbox" checked={includeReport} onChange={e=>{setIncludeReport(e.target.checked);setApproved(false);}}/> Allega report tecnico</label>
        {includeReport&&device&&<label className="flex gap-2 items-center min-h-[44px] text-sm"><input type="checkbox" checked={includeDevice} onChange={e=>{setIncludeDevice(e.target.checked);setApproved(false);}}/> Includi modello dispositivo e versione Android</label>}
        {includeReport&&<details className="rounded-xl border border-pal-lilac/60 dark:border-white/[0.1] p-3"><summary className="min-h-[36px] text-sm font-semibold cursor-pointer">Anteprima JSON da allegare</summary><pre tabIndex={0} className="max-h-60 overflow-auto whitespace-pre-wrap break-all text-[11px] leading-relaxed">{reviewedJson}</pre></details>}
        <label className="flex gap-2 items-start text-sm min-h-[44px]"><input type="checkbox" className="mt-1 shrink-0" checked={approved} onChange={e=>setApproved(e.target.checked)}/> Ho controllato i dati selezionati e voglio aprire la bozza email.</label>
        <button type="button" disabled={!approved} onClick={compose} className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm disabled:opacity-50"><Mail className="w-4 h-4"/> Apri bozza email</button>
        {includeReport&&<button type="button" onClick={downloadReviewed} className="w-full min-h-[44px] rounded-xl border border-pal-lilac/65 text-sm font-semibold text-pal-royal dark:text-pal-lilac">Scarica JSON esaminato</button>}
        <button type="button" onClick={()=>{setPreview(null);setApproved(false);setNotice('');}} className="w-full text-sm min-h-[44px] text-pal-muted dark:text-pal-lilac">Chiudi anteprima</button>
      </div>}
    </Group>
    <button type="button" onClick={exportNow} className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm"><Download className="w-4 h-4"/> Esporta report diagnostico</button>
    <p className={MUTED}>Il JSON contiene solo categorie tecniche e codici HTTP, non URL, articoli, ricerche, email o messaggi dei log. Nessun invio automatico.</p>
    {notice&&<p role="status" className="text-sm text-pal-muted dark:text-pal-lilac">{notice}</p>}
  </section>;
}
