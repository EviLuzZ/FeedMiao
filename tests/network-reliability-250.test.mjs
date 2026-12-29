import test from 'node:test';
import assert from 'node:assert/strict';
import {createForegroundRefreshScheduler, OfflineError} from '../src/lib/networkAvailability.ts';
import {RequestBackoff, RequestFailure, annotateRetry, retryAtForError} from '../src/lib/requestBackoff.ts';
import {latestVerifiedTimestamp, advanceVerifiedTimestamp, formatFriendlyError} from '../src/lib/statusFormatting.ts';
import {mergeArticlesWithArchive} from '../src/lib/articleArchive.ts';
import {createServer} from 'vite';

test('offline cancels foreground timer; reconnect coalesces, invisible pages do not poll',()=>{
  let now=0,last=0,online=true,visible=true,calls=0,amazon=0,id=0;
  const timers=new Map();
  const scheduler=createForegroundRefreshScheduler({intervalMs:60000,now:()=>now,lastAttempt:()=>last,visible:()=>visible,online:()=>online,
    refresh:()=>{calls++;last=now;},checkAmazon:()=>amazon++,setTimer:(fn,delay)=>{timers.set(++id,{fn,at:now+delay});return id;},clearTimer:i=>timers.delete(i)});
  const advance=ms=>{now+=ms;for(const [i,t] of [...timers])if(t.at<=now){timers.delete(i);t.fn();}};
  scheduler.start();assert.equal(timers.size,1);
  online=false;scheduler.offline();advance(120000);assert.equal(calls,0);assert.equal(timers.size,0);
  online=true;scheduler.online();scheduler.online();assert.equal(timers.size,1);
  advance(1499);assert.equal(calls,0);advance(1);assert.equal(calls,1);assert.equal(amazon,1);
  visible=false;scheduler.visibility();advance(120000);assert.equal(calls,1);assert.equal(timers.size,0);
  visible=true;scheduler.visibility();assert.equal(calls,2);assert.equal(timers.size,1);
  scheduler.stop();assert.equal(timers.size,0);
});

test('first HTTP failure exposes Retry-After, cooldown grows and offline/abort do not penalize source',()=>{
  let now=Date.parse('2026-12-29T10:00:00Z');
  const backoff=new RequestBackoff(()=>now,()=>0);
  const error=new RequestFailure('HTTP 503',503,'120');
  annotateRetry(error,backoff.failure('feed',error));
  assert.equal(Date.parse(retryAtForError(error)),now+120000);
  assert.throws(()=>backoff.assertReady('feed'),e=>e.name==='BackoffError'&&e.message.includes('HTTP 503')&&e.retryAt===error.retryAt);
  now+=120000;backoff.assertReady('feed');
  assert.equal(backoff.failure('feed',new RequestFailure('HTTP 503',503)),now+120000);
  backoff.success('feed');backoff.assertReady('feed');
  assert.equal(backoff.failure('offline',new OfflineError()),undefined);
  assert.equal(backoff.failure('abort',new DOMException('Aborted','AbortError')),undefined);
  assert.equal(backoff.failure('invalid',new Error('Il feed RSS non contiene XML valido.')),now+300000);
  assert.equal(backoff.failure('gone',new RequestFailure('HTTP 410',410)),now+300000);
  assert.match(formatFriendlyError('HTTP 410'),/non più disponibile/);
});

test('last successful check uses validation timestamp, not refreshed cache timestamp',()=>{
  const early='2026-12-29T10:00:00Z',late='2026-12-29T11:00:00Z';
  assert.equal(latestVerifiedTimestamp([{ok:true,fromCache:true,validatedAt:early}],late),early);
  assert.equal(latestVerifiedTimestamp([{ok:true,fromCache:true}],late),null);
  assert.equal(latestVerifiedTimestamp([{ok:false,validatedAt:late}],late),null);
  assert.equal(advanceVerifiedTimestamp(late,early),late);
});

test('pausing all RSS sources retains archived articles; only unfollowing removes their archive',()=>{
  const art=(id,feedId)=>({id,articleKey:id,feedId,title:id,link:'https://example.com/'+id,sourceName:feedId,sourceUrl:'https://example.com',faviconUrl:'',category:'News',author:'',publishedAt:'2026-12-29T10:00:00Z',excerpt:'Text',paragraphs:['Text'],imageUrl:'',readMinutes:1});
  const old=[art('a','1'),art('b','2')];
  assert.deepEqual(mergeArticlesWithArchive(old,[],new Set(['1','2'])).merged,old);
  assert.deepEqual(mergeArticlesWithArchive(old,[],new Set(['2'])).merged,[old[1]]);
  assert.equal(mergeArticlesWithArchive(old,[],new Set()).merged.length,0);
});

test('native feed refresh does not dispatch offline, then reports real 503 and skips during cooldown',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');let online=false,calls=0;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{get onLine(){return online;}}});
  globalThis.window={SfogliaNative:{fetchUrl(id){calls++;queueMicrotask(()=>window.__sfogliaNativeCallback(id,JSON.stringify({ok:false,status:503,retryAfter:'120'})));}}};
  try{
    const {fetchBatchFeeds}=await server.ssrLoadModule('/src/lib/clientRss.ts');
    const feed={id:'a',url:'https://example.com/feed',siteUrl:'https://example.com',name:'Feed',category:'News',faviconUrl:''};
    let result=await fetchBatchFeeds([feed],true);assert.equal(calls,0);assert.equal(result.feedStatuses[0].ok,false);assert.match(result.feedStatuses[0].error,/offline/i);
    online=true;result=await fetchBatchFeeds([feed],true);
    assert.equal(calls,1);assert.equal(result.feedStatuses[0].error,'HTTP 503');assert.ok(Date.parse(result.feedStatuses[0].retryAt)>Date.now()+110000);
    const second=await fetchBatchFeeds([feed],true);assert.equal(calls,1);assert.equal(second.feedStatuses[0].retryAt,result.feedStatuses[0].retryAt);
  }finally{if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;delete globalThis.window;await server.close();}
});

test('web API rate limit is not converted into an empty success or repeated fallback request',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  const original=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;return new Response('rate limited',{status:429,headers:{'Retry-After':'120'}});};
  try{
    const {fetchBatchFeeds}=await server.ssrLoadModule('/src/lib/clientRss.ts');
    const feed={id:'a',url:'https://example.com/feed',siteUrl:'https://example.com',name:'Feed',category:'News',faviconUrl:''};
    const first=await fetchBatchFeeds([feed],true);assert.equal(calls,1);assert.equal(first.feedStatuses[0].ok,false);assert.ok(Date.parse(first.feedStatuses[0].retryAt)>Date.now()+110000);
    const second=await fetchBatchFeeds([feed],true);assert.equal(calls,1);assert.equal(second.feedStatuses[0].ok,false);
  }finally{globalThis.fetch=original;await server.close();}
});

test('foreground timer callbacks have no accidental receiver on source mutations or lifecycle changes',()=>{
  let id=0,online=true,visible=true;
  const timers=new Set();
  function setTimer(_fn,_delay){
    assert.equal(this,undefined,'native timer must not receive scheduler options as this');
    timers.add(++id);return id;
  }
  function clearTimer(timer){
    assert.equal(this,undefined,'native timer must not receive scheduler options as this');
    assert.ok(timers.delete(timer),'must cancel a live timer exactly once');
  }
  const create=()=>createForegroundRefreshScheduler({intervalMs:60000,now:()=>0,lastAttempt:()=>0,
    online:()=>online,visible:()=>visible,refresh(){},checkAmazon(){},setTimer,clearTimer});
  let scheduler=create();scheduler.start();assert.equal(timers.size,1);
  scheduler.stop();assert.equal(timers.size,0);
  scheduler=create();scheduler.start();assert.equal(timers.size,1);
  scheduler.stop();assert.equal(timers.size,0);
  scheduler=create();scheduler.start();
  visible=false;scheduler.visibility();assert.equal(timers.size,0);
  visible=true;scheduler.visibility();assert.equal(timers.size,1);
  online=false;scheduler.offline();assert.equal(timers.size,0);
  online=true;scheduler.online();assert.equal(timers.size,1);
  scheduler.stop();scheduler.stop();assert.equal(timers.size,0);
});
