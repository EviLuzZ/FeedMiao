import {classifyDiagnosticError,countBackoffSkip} from './diagnosticCounters.ts';

/** Retry-After can be delta seconds or an HTTP date; never export the raw header. */
export function retryAfterMs(value:unknown,now=Date.now()):number{
  if(typeof value!=='string'||!value.trim())return 0;
  const seconds=/^\d+$/.test(value.trim())?Number(value.trim())*1000:Date.parse(value)-now;
  return Number.isFinite(seconds)?Math.max(0,Math.min(seconds,24*60*60_000)):0;
}
export class RequestFailure extends Error{
  readonly status?:number; readonly retryAfter?:string;
  constructor(message:string,status?:number,retryAfter?:string){super(message);this.status=status;this.retryAfter=retryAfter;}
}
export class BackoffError extends Error{
  readonly remainingMs:number; readonly retryAt:string;
  constructor(remainingMs:number,until=Date.now()+remainingMs,status?:number){super('Aggiornamento sospeso temporaneamente'+(status?' (HTTP '+status+')':'')+'; riprova tra '+Math.ceil(remainingMs/1000)+' s.');this.name='BackoffError';this.remainingMs=remainingMs;this.retryAt=new Date(until).toISOString();}
}
type Entry={attempts:number;until:number;forgetAt:number;status?:number};

export function retryAtForError(error:unknown):string|undefined {
  const value=error instanceof Error?(error as Error & {retryAt?:unknown}).retryAt:undefined;
  return typeof value==='string'&&Number.isFinite(Date.parse(value))?value:undefined;
}
export function annotateRetry(error:unknown,until:number|undefined):unknown {
  if(until!==undefined&&error instanceof Error&&Object.isExtensible(error))Object.assign(error,{retryAt:new Date(until).toISOString()});
  return error;
}
/** Session-only per-request cooldown; no timers, no persisted URLs, bounded LRU. */
export class RequestBackoff{
  private entries=new Map<string,Entry>();
  private now:()=>number; private random:()=>number; private maxEntries:number;
  constructor(now=Date.now,random=Math.random,maxEntries=200){this.now=now;this.random=random;this.maxEntries=maxEntries;}
  assertReady(key:string){
    const value=this.entries.get(key);
    if(!value)return;
    const now=this.now();
    if(value.until>now){countBackoffSkip();throw new BackoffError(value.until-now,value.until,value.status);}
    if(value.forgetAt<=now)this.entries.delete(key);
  }
  success(key:string){this.entries.delete(key);}
  failure(key:string,error:unknown){
    if(error instanceof BackoffError||(error instanceof Error&&['AbortError','OfflineError'].includes(error.name)))return;
    const {category,httpStatus}=classifyDiagnosticError(error);
    const status=error instanceof RequestFailure?error.status??httpStatus:httpStatus;
    const transient=category==='timeout'||category==='network'||category==='price_unavailable'||status===429||(status!==null&&status>=500);
    const denied=status===403||status===401||category==='blocked';
    const invalid=category==='invalid_feed'||status===404||status===410;
    if(!transient&&!denied&&!invalid)return;
    const now=this.now(),old=this.entries.get(key);
    const attempts=Math.min(8,old&&old.forgetAt>now?old.attempts+1:1);
    // First failure waits at least 60 seconds; persistent issues back off to 30 minutes.
    const base=denied||invalid?5*60_000:60_000;
    const delay=Math.min(30*60_000,base*2**(attempts-1));
    const retry=error instanceof RequestFailure?retryAfterMs(error.retryAfter,now):0;
    const until=now+Math.max(retry,Math.min(30*60_000,delay*(1+0.2*this.random())));
    this.entries.delete(key);
    this.entries.set(key,{attempts,until,forgetAt:until+60*60_000,status:status??undefined});
    while(this.entries.size>this.maxEntries)this.entries.delete(this.entries.keys().next().value!);
    return until;
  }
}
