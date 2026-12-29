import { ResourceCache } from './resourceBudget.ts';

/** Session-only negative cache for remote image URLs. Never stores image bytes or writes to disk. */
export class ImageFailureCache {
  private cache: ResourceCache<true>;
  private readonly ttlMs:number;
  constructor(ttlMs=2*60_000, now=Date.now, maxEntries=300, maxWeight=256*1024) {
    this.ttlMs=ttlMs;
    this.cache=new ResourceCache<true>(maxEntries,maxWeight,now);
  }
  private key(url:string):string {
    if(!url||url.length>1800)return '';
    try{const parsed=new URL(url);return /^https?:$/.test(parsed.protocol)&&!parsed.username&&!parsed.password?url:'';}catch{return '';}
  }
  failed(url:string,online=true):void {
    const key=this.key(url);
    if(key&&online)this.cache.set(key,true,this.ttlMs,80+2*key.length);
  }
  isBlocked(url:string):boolean {return Boolean(this.cache.peek(url));}
  retry(url:string):void {this.cache.delete(url);}
  prune():void {this.cache.prune();}
  clear():void {this.cache.clear();}
  get metrics(){return {entries:this.cache.size,estimatedBytes:this.cache.weight,...this.cache.metrics};}
}
export const imageFailureCache=new ImageFailureCache();
