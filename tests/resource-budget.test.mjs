import test from 'node:test';
import assert from 'node:assert/strict';
import {ResourceCache,SharedRequests} from '../src/lib/resourceBudget.ts';
import {mergeArticlesWithArchive,reuseArticleList} from '../src/lib/articleArchive.ts';
import {buildUnifiedFeed} from '../src/lib/unifiedFeed.ts';

const deferred=()=>{let resolve,reject;const promise=new Promise((res,rej)=>{resolve=res;reject=rej;});return {promise,resolve,reject};};
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('temporary cache expires, respects byte budget, evicts least recently used and rejects oversized objects',()=>{
  let now=0;
  const cache=new ResourceCache(3,10,()=>now);
  cache.set('a','a',100,4);cache.set('b','b',100,4);assert.equal(cache.get('a'),'a');
  cache.set('c','c',100,4);assert.equal(cache.get('b'),undefined);assert.equal(cache.weight,8);
  cache.set('huge','huge',100,11);assert.equal(cache.get('huge'),undefined);
  now=100;cache.prune();assert.equal(cache.size,0);assert.equal(cache.weight,0);
  cache.set('x','x',100,1);cache.clear();assert.equal(cache.get('x'),undefined);
});

test('three concurrent callers for the same URL only start one request',async()=>{
  const pool=new SharedRequests(3);const gate=deferred();let count=0;
  const task=()=>{count++;return gate.promise;};
  const results=[pool.run('same',task),pool.run('same',task),pool.run('same',task)];
  await flush();assert.equal(count,1);
  gate.resolve('ok');assert.deepEqual(await Promise.all(results),['ok','ok','ok']);
  // A caller after settlement never joins a completed promise.
  assert.equal(await pool.run('same',async()=> 'new'),'new');
});

test('queue bounds actual concurrency and cancels pending work before it begins',async()=>{
  const pool=new SharedRequests(2);let active=0,peak=0,started=0;
  const gates=Array.from({length:5},deferred);
  const controllers=gates.map(()=>new AbortController());
  const promises=gates.map((gate,i)=>pool.run(String(i),async()=>{started++;peak=Math.max(peak,++active);await gate.promise;active--;return i},controllers[i].signal));
  const settled=Promise.allSettled(promises);
  await flush();assert.equal(started,2);
  controllers[4].abort();gates[0].resolve();gates[1].resolve();
  await flush();assert.equal(started,4);gates[2].resolve();gates[3].resolve();
  const result=await settled;assert.equal(peak,2);assert.equal(result[4].reason.name,'AbortError');
});

test('cancelling one subscriber never aborts a shared request for another',async()=>{
  const pool=new SharedRequests(1);const controller=new AbortController();const gate=deferred();let signal;
  const first=pool.run('key',s=>{signal=s;return gate.promise;},controller.signal);
  const second=pool.run('key',()=>Promise.reject(new Error('duplicate')));
  await flush();controller.abort();await assert.rejects(first,{name:'AbortError'});
  assert.equal(signal.aborted,false);gate.resolve(42);assert.equal(await second,42);
});

test('a running native request keeps its concurrency slot after all consumers cancel',async()=>{
  const pool=new SharedRequests(1,false);const controller=new AbortController();const gate=deferred();let secondStarted=false;
  const first=pool.run('native',()=>gate.promise,controller.signal);
  const other=pool.run('other',async()=>{secondStarted=true;return 'ok';});
  await flush();controller.abort();await assert.rejects(first,{name:'AbortError'});await flush();
  assert.equal(secondStarted,false);gate.resolve('unused');assert.equal(await other,'ok');
});

const art=(id,feedId='rss',title='Article '+id)=>({id,articleKey:id,feedId,title,link:'https://example.com/'+id,sourceName:feedId,sourceUrl:'https://example.com',faviconUrl:'',category:'Generale',author:'',publishedAt:'2026-12-27T10:00:00Z',excerpt:'Text',paragraphs:['Text'],imageUrl:'',readMinutes:1});
test('unchanged RSS and Telegram data retain object and array references; existing resolved cover survives',()=>{
  const first={...art('a'),imageUrl:'https://example.com/p.jpg'},old=[first];
  const result=mergeArticlesWithArchive(old,[art('a')],new Set(['rss']));
  assert.equal(result.merged,old);assert.equal(result.newlyAdded.length,0);
  const changed=mergeArticlesWithArchive(old,[{...art('a'),title:'Changed'}],new Set(['rss']));
  assert.notEqual(changed.merged,old);assert.equal(changed.merged[0].imageUrl,first.imageUrl);
  const telegram=[art('b','tg_test')];assert.equal(reuseArticleList(telegram,[art('b','tg_test')]),telegram);
});

test('shared feed model applies source, platform and unread filters, dedupes links and keeps total unread keys',()=>{
  const a=art('a'),b=art('b'),tg=art('tg','tg_test'),yt=art('yt','yt_test');
  const source={rss:[a,b],telegram:[tg,{...tg,articleKey:'copy'}],youtube:[yt]};
  const options={platform:'all',sourceId:null,category:'Tutti',unreadOnly:true,groupDuplicates:false,showTelegram:true,showYouTube:false};
  const model=buildUnifiedFeed(source,options,new Set(['a']));
  assert.deepEqual(model.clusters.map(c=>c.primary.articleKey),['b','tg']);
  assert.deepEqual(model.unreadKeys,['b','tg']);
  const only=buildUnifiedFeed(source,{...options,platform:'telegram'},new Set());
  assert.equal(only.clusters.length,1);assert.equal(only.clusters[0].platform,'telegram');
});

test('cache rejects nonfinite TTLs and does not retain immortal entries',()=>{
  let now=0;
  const cache=new ResourceCache(4,100,()=>now);
  for(const ttl of [NaN,Infinity,-Infinity,0,-1]) cache.set(String(ttl),{},ttl,1);
  assert.equal(cache.size,0);
  cache.set('valid','ok',10,1);now=11;assert.equal(cache.get('valid'),undefined);
  assert.equal(cache.weight,0);
});

test('same-tick cancellation before dispatch skips both web and native tasks and releases queue slot',async()=>{
  for(const cancelRunning of [true,false]){
    const pool=new SharedRequests(1,cancelRunning);
    const c=new AbortController();let calls=0;
    const pending=pool.run('cancel',async()=>{calls++;return 'wrong';},c.signal);
    c.abort();
    await assert.rejects(pending,{name:'AbortError'});
    assert.equal(await pool.run('next',async()=> 'ok'),'ok');
    assert.equal(calls,0);
  }
});
