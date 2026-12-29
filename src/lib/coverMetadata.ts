import { CoverLookupBudget } from './coverRecovery.ts';
import { ResourceCache, SharedRequests } from './resourceBudget.ts';

export type CoverLookupResult={url:string;status:'found'|'missing'|'deferred'};
export type CoverLookupEvent='metadataCacheHit'|'metadataRequest'|'metadataShared'|'budgetSkipped'|'offlineSkipped';
type Entry={urls:string[];checkedAt:number};
type FetchResult={urls:string[];transient?:boolean;deferred?:boolean};
const result=(url:string):CoverLookupResult=>({url,status:url?'found':'missing'});
const deferred:CoverLookupResult={url:'',status:'deferred'};

/** Shared, byte-bounded metadata only. Budget applies to actual uncached automatic requests. */
export class CoverMetadataResolver {
  private cache:ResourceCache<Entry>;
  private requests=new SharedRequests<FetchResult>(2,true,true);
  private generation=0;
  private readonly budget:CoverLookupBudget;
  private readonly now:()=>number;
  constructor(budget:CoverLookupBudget,now=Date.now) {
    this.budget=budget;this.now=now;
    this.cache=new ResourceCache<Entry>(240,256*1024,now);
  }
  async lookup(options:{key:string;automatic:boolean;online:()=>boolean;signal?:AbortSignal;allowed:(url:string)=>boolean;
    fetch:(signal:AbortSignal,refresh:boolean)=>Promise<FetchResult>;record?:(event:CoverLookupEvent)=>void}, retrySharedDeferred=true):Promise<CoverLookupResult>{
    const {key,automatic,online,signal,allowed,fetch,record}=options;
    if(signal?.aborted)return deferred;
    const candidate=(entry:Entry)=>entry.urls.find(allowed)||'';
    // Explicit retries can refresh exhausted metadata after 60 seconds; repeated taps reuse the previous result.
    const cached=this.cache.get(key,entry=>automatic||Boolean(candidate(entry))||this.now()-entry.checkedAt<60_000);
    if(cached){record?.('metadataCacheHit');return result(candidate(cached));}
    if(!online()){record?.('offlineSkipped');return deferred;}
    const generation=this.generation, requestKey=JSON.stringify([generation,key]);
    const shared=this.requests.has(requestKey);
    if(shared)record?.('metadataShared');
    try{
      const response=await this.requests.run(requestKey,async sharedSignal=>{
        if(!online()||sharedSignal.aborted){record?.('offlineSkipped');return {urls:[],deferred:true};}
        if(automatic&&!this.budget.reserve(key)){record?.('budgetSkipped');return {urls:[],deferred:true};}
        record?.('metadataRequest');
        const value=await fetch(sharedSignal,!automatic);
        if(!sharedSignal.aborted&&online()&&generation===this.generation){
          const ttl=value.transient?30_000:value.urls.length?24*60*60_000:15*60_000;
          this.cache.set(key,{urls:value.urls,checkedAt:this.now()},ttl,128+2*(key.length+value.urls.reduce((sum,url)=>sum+url.length,0)));
        }
        return value;
      },signal);
      if(signal?.aborted||generation!==this.generation||!online())return deferred;
      if(response.deferred){
        if(!automatic&&shared&&retrySharedDeferred)return this.lookup(options,false);
        return deferred;
      }
      return result(response.urls.find(allowed)||'');
    }catch(error){
      if(signal?.aborted||generation!==this.generation||!online()||(error instanceof Error&&error.name==='AbortError'))return deferred;
      if(generation===this.generation)this.cache.set(key,{urls:[],checkedAt:this.now()},30_000,128+2*key.length);
      return result('');
    }
  }
  clear(){this.generation++;this.cache.clear();this.budget.clear();}
  prune(){this.cache.prune();}
  get metrics(){return {entries:this.cache.size,estimatedBytes:this.cache.weight,...this.cache.metrics};}
}
