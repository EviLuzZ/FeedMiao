import { countSharedJoin } from './diagnosticCounters.ts';

/** Disposable, bounded TTL/LRU storage. Weight is a conservative estimate, not measured heap. */
export class ResourceCache<T> {
  private entries = new Map<string, {value:T; expires:number; weight:number}>();
  private bytes = 0;
  private hits = 0;
  private misses = 0;
  private readonly maxEntries:number;
  private readonly maxWeight:number;
  private readonly now:()=>number;
  constructor(maxEntries:number,maxWeight:number,now=Date.now){this.maxEntries=maxEntries;this.maxWeight=maxWeight;this.now=now;}
  get size() { return this.entries.size; }
  get weight() { return this.bytes; }
  get metrics(){return {hits:this.hits,misses:this.misses};}
  private remove(key:string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.bytes -= entry.weight;
    this.entries.delete(key);
  }
  delete(key:string) { this.remove(key); }
  peek(key:string):T|undefined {
    const entry=this.entries.get(key);
    if(!entry)return undefined;
    if(entry.expires<=this.now()){this.remove(key);return undefined;}
    return entry.value;
  }
  get(key:string,usable:(value:T)=>boolean=()=>true): T|undefined {
    const entry = this.entries.get(key);
    if (!entry) {this.misses++;return undefined;}
    if (entry.expires <= this.now()) { this.remove(key); this.misses++;return undefined; }
    if(!usable(entry.value)){this.misses++;return undefined;}
    this.hits++;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }
  prune() {
    const now = this.now();
    for (const [key,entry] of this.entries) if (entry.expires <= now) this.remove(key);
  }
  set(key:string,value:T,ttl:number,weight:number) {
    this.remove(key);
    this.prune();
    if (!Number.isFinite(weight) || weight < 0 || weight > this.maxWeight || !Number.isFinite(ttl) || ttl <= 0) return;
    this.entries.set(key,{value,expires:this.now()+ttl,weight});
    this.bytes += weight;
    while (this.entries.size > this.maxEntries || this.bytes > this.maxWeight) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.remove(oldest);
    }
  }
  clear() { this.entries.clear(); this.bytes = 0; }
}

type Subscriber<T> = {resolve:(value:T)=>void; reject:(reason:unknown)=>void; cleanup:()=>void};
type Pending<T> = {
  key:string; task:(signal:AbortSignal)=>Promise<T>; controller:AbortController;
  clients:Set<Subscriber<T>>; running:boolean;
};
function abortError() { return new DOMException('Richiesta annullata','AbortError'); }

/** One active operation per key. A consumer can cancel without aborting another consumer.
 * Native calls cannot be interrupted after dispatch: keep their slots until completion.
 */
export class SharedRequests<T> {
  private active = new Map<string,Pending<T>>();
  private queue:Pending<T>[] = [];
  private running = 0;
  private readonly concurrency:number;
  private readonly cancelRunning:boolean;
  private readonly measured:boolean;
  constructor(concurrency=4,cancelRunning=true,measured=false){this.concurrency=Math.max(1,concurrency);this.cancelRunning=cancelRunning;this.measured=measured;}
  has(key:string):boolean { return this.active.has(key); }
  run(key:string, task:(signal:AbortSignal)=>Promise<T>, signal?:AbortSignal):Promise<T> {
    if (signal?.aborted) return Promise.reject(abortError());
    let entry = this.active.get(key);
    if (!entry) {
      entry = {key,task,controller:new AbortController(),clients:new Set(),running:false};
      this.active.set(key,entry);
      this.queue.push(entry);
    }
    else if(this.measured)countSharedJoin();
    const current = entry;
    const result = new Promise<T>((resolve,reject)=>{
      const cancel = () => {
        current.clients.delete(client);
        client.cleanup();
        reject(abortError());
        if (!current.clients.size && (!current.running || this.cancelRunning)) {
          if (this.active.get(key)===current) this.active.delete(key);
          current.controller.abort();
          if (!current.running) this.queue = this.queue.filter(item=>item!==current);
        }
      };
      const client:Subscriber<T>={resolve,reject,cleanup:()=>signal?.removeEventListener('abort',cancel)};
      current.clients.add(client);
      signal?.addEventListener('abort',cancel,{once:true});
    });
    this.pump();
    return result;
  }
  private pump() {
    while (this.running < this.concurrency && this.queue.length) {
      const entry = this.queue.shift()!;
      if (!entry.clients.size || entry.controller.signal.aborted) continue;
      entry.running = true;
      this.running++;
      const settle = (notify:(client:Subscriber<T>)=>void) => {
        if (this.active.get(entry.key)===entry) this.active.delete(entry.key);
        const clients=[...entry.clients];
        entry.clients.clear();
        this.running--;
        for(const client of clients){client.cleanup();notify(client);}
        this.pump();
      };
      void Promise.resolve().then(()=>{
        // A subscriber may cancel synchronously before the task actually starts.
        if (!entry.clients.size || entry.controller.signal.aborted) throw abortError();
        return entry.task(entry.controller.signal);
      }).then(
        value=>settle(client=>client.resolve(value)),
        error=>settle(client=>client.reject(error))
      );
    }
  }
}
