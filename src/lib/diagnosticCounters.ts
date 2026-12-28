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
let sharedJoins=0;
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
  catch(error){result=isAbort(error)?'cancelled':'error';throw error;}
  finally{
    counters.active--;counters.totalMs+=duration(start);
    if(result==='ok')counters.ok++;
    else if(result==='cancelled')counters.cancelled++;
    else counters.failed++;
  }
}
export function measureNativeRequest<T>(task:()=>Promise<T>):Promise<T>{return measureRequest('native',task,()=> 'ok');}
/** HTTP response headers or error; full parsing time is measured by platform refreshes. */
export const diagnosticFetch:typeof fetch=(input,init)=>measureRequest('http',()=>fetch(input,init),value=>value.ok?'ok':'error');
export function getDiagnosticCounters(){
  const platform=(id:RefreshPlatform)=>({active:refresh[id].active,last:refresh[id].last?{...refresh[id].last}:null});
  return {sessionStartedAt,sharedJoins,network:{native:{...network.native},http:{...network.http}},
    refresh:{rss:platform('rss'),telegram:platform('telegram'),youtube:platform('youtube'),amazon:platform('amazon')}};
}
