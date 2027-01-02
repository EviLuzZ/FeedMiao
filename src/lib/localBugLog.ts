import {getEffectiveInstalledVersion} from './appUpdater.ts';
import {classifyDiagnosticError,getRecentDiagnosticErrors} from './diagnosticCounters.ts';
import {readErrorLogs,type AppErrorLog} from './errorLogger.ts';
import {nativeServices} from './nativeServices.ts';

export type NativeCrashEntry={at:number;kind:string;version?:string;exception?:string;frames?:string[];status?:number};
const reasons=['crash','native_crash','anr','low_memory','java_exception'] as const;
const safeClass=/^(?:app\.sfoglia\.rss\.|android\.|androidx\.|com\.getcapacitor\.|java\.|javax\.|kotlin\.)[A-Za-z0-9_.$]{1,160}$/;
const safeFrame=/^(?:app\.sfoglia\.rss\.|android\.webkit\.|com\.getcapacitor\.)[A-Za-z0-9_.$]{1,160}:[-0-9]{1,8}$/;
const bookErrors=['MiaoBooks: importazione non riuscita','MiaoBooks: scansione non disponibile','MiaoBooks: apertura PDF non riuscita','MiaoBooks: apertura EPUB non riuscita'];
const jsTypes:[RegExp,string][]=[[/illegal invocation/i,'Illegal invocation'],[/TypeError/i,'TypeError'],[/ReferenceError/i,'ReferenceError'],[/SyntaxError/i,'SyntaxError'],[/RangeError/i,'RangeError'],[/SecurityError/i,'SecurityError'],[/QuotaExceededError/i,'QuotaExceededError'],[/AbortError/i,'AbortError']];
function date(at:unknown){const time=typeof at==='number'?at:typeof at==='string'?Date.parse(at):NaN;return Number.isFinite(time)&&time>=0&&time<=Date.now()+86400000?new Date(time).toISOString():null;}
/** Strict allowlist: never output free text from error messages, filenames, URLs, paths or stack traces. */
export function safeLocalErrorLine(log:AppErrorLog):string {
 const kind=bookErrors.includes(log.message)?log.message:jsTypes.find(([pattern])=>pattern.test(log.message))?.[1]??(()=>{const e=classifyDiagnosticError(log.message);return e.httpStatus?'HTTP '+e.httpStatus:e.category;})();
 const location=log.details?.match(/^(?:(?:main|index|chunk|vendor|assets)-[A-Za-z0-9_-]{1,80}\.js|(?:main|index)\.js):[0-9]{1,7}(?::[0-9]{1,7})?$/)?.[0];
 const source=['runtime','promise','ui','rss','drive','network'].includes(log.source)?log.source:'runtime';
 return '['+(date(log.timestamp)??'data non disponibile')+'] '+source+' · '+kind+(location?' · '+location:'');
}
export function normalizeNativeCrashEntries(input:unknown):NativeCrashEntry[]{
 if(!Array.isArray(input))return [];
 return input.slice(0,20).flatMap(raw=>{
  if(!raw||typeof raw!=='object'||!date(raw.at)||!reasons.includes(raw.kind))return [];
  const entry:NativeCrashEntry={at:raw.at,kind:raw.kind};
  if(typeof raw.version==='string'&&/^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[a-zA-Z0-9.-]{1,30})?$/.test(raw.version))entry.version=raw.version;
  if(typeof raw.exception==='string'&&safeClass.test(raw.exception))entry.exception=raw.exception;
  if(Array.isArray(raw.frames))entry.frames=raw.frames.filter((v:unknown):v is string=>typeof v==='string'&&safeFrame.test(v)).slice(0,12);
  if(Number.isInteger(raw.status)&&raw.status>=-255&&raw.status<=255)entry.status=raw.status;
  return [entry];
 });
}
export async function readNativeCrashEntries():Promise<{entries:NativeCrashEntry[];available:boolean}>{
 try{const p=nativeServices();if(!p?.getLocalCrashLog)return {entries:[],available:false};const r=await p.getLocalCrashLog();return {entries:normalizeNativeCrashEntries(r.entries),available:true};}catch{return {entries:[],available:false};}
}
export function formatLocalBugLog(native:NativeCrashEntry[],errors=readErrorLogs(),requests=getRecentDiagnosticErrors(),version=getEffectiveInstalledVersion()){
 const safeVersion=/^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[a-zA-Z0-9.-]{1,30})?$/.test(version)?version:'non disponibile';
 const local=errors.slice(0,50).map(safeLocalErrorLine);
 const crashes=normalizeNativeCrashEntries(native).map(e=>'['+date(e.at)+'] Android · '+e.kind+(e.version?' · v'+e.version:'')+(e.exception?' · '+e.exception:'')+(e.status!==undefined?' · status '+e.status:'')+(e.frames?.length?'\n  '+e.frames.join('\n  '):''));
 const req=requests.slice(0,50).flatMap(e=>['native','http','rss','telegram','youtube','amazon'].includes(e.kind)&&['http','timeout','network','invalid_feed','backoff','blocked','price_unavailable','other'].includes(e.category)?[e.kind+' · '+e.category+(typeof e.httpStatus==='number'&&Number.isInteger(e.httpStatus)&&e.httpStatus>=400&&e.httpStatus<=599?' '+e.httpStatus:'')]:[]);
 return ['FeedMiao · Log tecnico locale','Versione: '+safeVersion,'Acquisizione: '+new Date().toISOString(),'','Arresti Android:',...(crashes.length?crashes:['Nessun arresto disponibile.']),'','Errori app:',...(local.length?local:['Nessun errore registrato.']),'','Richieste di rete (sessione):',...(req.length?req:['Nessun errore registrato.'])].join('\n');
}
