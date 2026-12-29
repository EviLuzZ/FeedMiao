/** Session-only, fixed-size technical counters. Never store request URLs, payloads, errors or identifiers. */
export type RefreshPlatform = 'rss'|'telegram'|'youtube'|'amazon';
type Outcome='ok'|'error'|'cancelled';
type RequestKind='native'|'http';
export type RefreshResult={at:number;durationMs:number;ok:number;failed:number;cancelled:boolean};
type Counters={started:number;ok:number;failed:number;cancelled:number;active:number;peak:number;totalMs:number};
const empty=():Counters=>({started:0,ok:0,failed:0,cancelled:0,active:0,peak:0,totalMs:0});
const network:Record<RequestKind,Counters>={native:empty(),http:empty()};
const refresh:Record<RefreshPlatform,{active:number;seq:number;last:RefreshResult|null}>={
  rss:{active:0,seq:0,last:null},telegram:{active:0,seq:0,last:null},youtube:{active:0,seq:0,last:null},amazon:{active:0,seq:0,last:null},
};
const sessionStartedAt=Date.now();
const scheduledWork={news:0,amazon:0,reconnect:0,digest:0};
export function countBackgroundWake(kind:keyof typeof scheduledWork){scheduledWork[kind]++;}
let sharedJoins=0, backoffSkips=0, forcedCacheBypasses=0, conditionalReuses=0;
export function countConditionalReuse(){conditionalReuses++;}
export function countBackoffSkip(){backoffSkips++;}
export function countForcedCacheBypass(){forcedCacheBypasses++;}
export type DiagnosticErrorCategory='http'|'timeout'|'network'|'invalid_feed'|'backoff'|'blocked'|'price_unavailable'|'other';
type ErrorEvent={kind:RequestKind|RefreshPlatform;category:DiagnosticErrorCategory;httpStatus:number|null};
const recentErrors:ErrorEvent[]=[];
export function classifyDiagnosticError(error:unknown):{category:DiagnosticErrorCategory;httpStatus:number|null}{
  const text=error instanceof Error?error.message:typeof error==='string'?error:'';
  if((error instanceof Error&&error.name==='BackoffError')||/aggiornamento sospeso temporaneamente/i.test(text))return {category:'backoff',httpStatus:null};
  if(/anti-bot|captcha|verifica di sicurezza/i.test(text))return {category:'blocked',httpStatus:null};
  if(/prezzo non leggibile|prezzo momentaneamente non leggibile|leggere automaticamente il prezzo/i.test(text))return {category:'price_unavailable',httpStatus:null};
  const status=text.match(/\bHTTP\s+([45]\d{2})\b/i);
  if(status)return {category:'http',httpStatus:Number(status[1])};
  if(/timeout|timed? out|tempo scaduto/i.test(text))return {category:'timeout',httpStatus:null};
  if(/XML|RSS\/Atom|non è un feed/i.test(text))return {category:'invalid_feed',httpStatus:null};
  if(/network|rete|connection|connessione|failed to fetch|offline|unable to resolve host|unknown host|socket|ECONNRESET|ENOTFOUND|impossibile contattare|impossibile leggere la risposta/i.test(text))return {category:'network',httpStatus:null};
  return {category:'other',httpStatus:null};
}
export function recordDiagnosticError(kind:ErrorEvent['kind'],error:unknown){
  recentErrors.unshift({kind,...classifyDiagnosticError(error)});
  if(recentErrors.length>50)recentErrors.pop();
}
let frameCount=0, frameMs=0, slowFrames=0;
export function recordScrollFrame(ms:number){
  if(!Number.isFinite(ms)||ms<=0||ms>250)return;
  frameCount++;frameMs+=ms;if(ms>32)slowFrames++;
}
export function getScrollMetrics(){return {sampledFrames:frameCount,meanFrameMs:frameCount?Math.round(frameMs/frameCount*10)/10:null,slowFrames};}
export function getRecentDiagnosticErrors(){return recentErrors.map(e=>({...e}));}

const clock=()=>typeof performance!=='undefined'?performance.now():Date.now();
const duration=(start:number)=>Math.max(0,Math.round(clock()-start));
const isAbort=(error:unknown)=>error instanceof Error&&error.name==='AbortError';

export function countSharedJoin(){sharedJoins++;}
export function beginMeasuredRefresh(platform:RefreshPlatform){
  const state=refresh[platform],seq=++state.seq,start=clock();
  state.active++;
  let finished=false;
  return (ok:number,failed:number,cancelled=false)=>{
    if(finished)return;
    finished=true;state.active--;
    if(seq===state.seq)state.last={at:Date.now(),durationMs:duration(start),ok,failed,cancelled};
  };
}
async function measureRequest<T>(kind:RequestKind,task:()=>Promise<T>,classify:(value:T)=>Outcome):Promise<T>{
  const counters=network[kind],start=clock();
  counters.started++;counters.active++;counters.peak=Math.max(counters.peak,counters.active);
  let result:Outcome='error';
  try{const value=await task();result=classify(value);return value;}
  catch(error){result=isAbort(error)?'cancelled':'error';if(result==='error')recordDiagnosticError(kind,error);throw error;}
  finally{
    counters.active--;counters.totalMs+=duration(start);
    if(result==='ok')counters.ok++;
    else if(result==='cancelled')counters.cancelled++;
    else counters.failed++;
  }
}
export function measureNativeRequest<T>(task:()=>Promise<T>):Promise<T>{return measureRequest('native',task,()=> 'ok');}
/** HTTP response headers or error; full parsing time is measured by platform refreshes. */
export const diagnosticFetch:typeof fetch=(input,init)=>measureRequest('http',()=>fetch(input,init),value=>{if(!value.ok)recordDiagnosticError('http','HTTP '+value.status);return value.ok?'ok':'error';});
type CoverOutcome='loaded'|'failed'|'lookup'|'missing'|'recovered'|'budgetSkipped'|'metadataCacheHit'|'metadataRequest'|'metadataShared'|'offlineSkipped'|'imageCooldown';
type CoverCounts=Record<CoverOutcome,number>;
const blankCover=():CoverCounts=>({loaded:0,failed:0,lookup:0,missing:0,recovered:0,budgetSkipped:0,metadataCacheHit:0,metadataRequest:0,metadataShared:0,offlineSkipped:0,imageCooldown:0});
const coverTotals=blankCover();
const coverOrigins=new Map<string,CoverCounts>();
const overflowCover=blankCover();
/** Only anonymous per-origin counters are exported; origin strings stay in bounded session memory. */
export function recordCoverOutcome(url:string,outcome:CoverOutcome){
  coverTotals[outcome]++;
  let origin:string;try{origin=new URL(url).origin;}catch{return;}
  let counts=coverOrigins.get(origin);
  if(!counts){
    if(coverOrigins.size>=32){overflowCover[outcome]++;return;}
    counts=blankCover();coverOrigins.set(origin,counts);
  }
  counts[outcome]++;
}
export function imageDiagnosticCounters(){
  return {totals:{...coverTotals},sources:Array.from(coverOrigins.values(),(counts,index)=>({slot:index+1,...counts})),overflow:{...overflowCover}};
}
export function getDiagnosticCounters(){
  const platform=(id:RefreshPlatform)=>({active:refresh[id].active,last:refresh[id].last?{...refresh[id].last}:null});
  return {scheduledWork:{...scheduledWork},images:imageDiagnosticCounters(),sessionStartedAt,sharedJoins,backoffSkips,forcedCacheBypasses,conditionalReuses,network:{native:{...network.native},http:{...network.http}},
    refresh:{rss:platform('rss'),telegram:platform('telegram'),youtube:platform('youtube'),amazon:platform('amazon')}};
}
