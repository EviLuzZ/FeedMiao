import { useState, type ReactNode } from 'react';
import { ArrowLeft, Download, RefreshCw, Send } from 'lucide-react';
import {collectDiagnosticReport,exportDiagnosticReport,type DiagnosticContext,type DiagnosticReport} from '../lib/diagnostics';
import {LocalErrorLogView} from './LocalErrorLogView';
import {sendContribution,technicalSummary} from '../lib/contributionReports';
import {ContributionConsent} from './ContributionConsent';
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
  const [sending,setSending]=useState(false);
  const review=()=>{const fresh=collectDiagnosticReport(context);setReport(fresh);setPreview(fresh);setNotice('');};
  const send=async()=>{
    if(!preview||sending)return;setSending(true);setNotice('');
    try{const id=await sendContribution('manualDiagnostic',{report:preview});setNotice('Report ricevuto. Riferimento: '+id);setPreview(null);}
    catch{setNotice('Invio non riuscito. Riprova tra un minuto o esporta il report.');}finally{setSending(false);}
  };
  const n=report.counters.network;
  const update=()=>{setReport(collectDiagnosticReport(context));setNotice('Rilevazione aggiornata.');};
  const exportNow=()=>{const fresh=collectDiagnosticReport(context);setReport(fresh);setNotice(exportDiagnosticReport(fresh)?'Report pronto per il salvataggio o la condivisione.':'Impossibile esportare il report. Riprova.');};
  return <section className="max-w-2xl mx-auto space-y-4 pb-6">
    <header className="flex items-center gap-2"><button type="button" className="w-12 h-12 shrink-0 -ml-2.5 flex items-center justify-center rounded-xl" onClick={onBack} aria-label="Torna indietro"><ArrowLeft className="w-5 h-5"/></button><h1 className="font-editorial text-[26px] font-semibold tracking-tight flex-1">Diagnostica</h1><button type="button" onClick={update} aria-label="Aggiorna rilevazione" className="w-11 h-11 flex items-center justify-center rounded-xl text-pal-royal dark:text-pal-amethyst"><RefreshCw className="w-5 h-5"/></button></header>
    <ContributionConsent/>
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
    <Group title="Invia diagnostica">
      <button type="button" onClick={review} disabled={sending} className="w-full px-4 py-3 min-h-[48px] flex items-center gap-3 text-left"><Send className="w-5 h-5 text-pal-royal dark:text-pal-amethyst"/><span className="text-sm font-semibold">Esamina e invia report tecnico</span></button>
      {preview&&<div className="p-4 space-y-3"><p className={MUTED}>Verranno inviati solo questi contatori tecnici. Non serve aver attivato il contributo automatico o avere un account.</p><pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all text-[11px]">{JSON.stringify(technicalSummary(preview),null,2)}</pre><button type="button" disabled={sending} onClick={()=>void send()} className="w-full min-h-12 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm">{sending?'Invio…':'Conferma invio'}</button><button type="button" disabled={sending} onClick={()=>setPreview(null)} className="w-full min-h-11 text-sm">Annulla</button></div>}
    </Group>
    <button type="button" onClick={exportNow} className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm"><Download className="w-4 h-4"/> Esporta report diagnostico</button>
    <p className={MUTED}>L’esportazione locale resta disponibile. Il report cloud contiene solo contatori tecnici, senza URL, articoli, ricerche, email o messaggi dei log.</p>
    {notice&&<p role="status" className="text-sm text-pal-muted dark:text-pal-lilac">{notice}</p>}
  </section>;
}
