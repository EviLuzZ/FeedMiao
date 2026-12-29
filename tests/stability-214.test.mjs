import test from 'node:test';
import assert from 'node:assert/strict';
import {RequestBackoff,RequestFailure,retryAfterMs} from '../src/lib/requestBackoff.ts';
import {ResourceCache} from '../src/lib/resourceBudget.ts';
import {classifyDiagnosticError} from '../src/lib/diagnosticCounters.ts';
import {createServer} from 'vite';

test('backoff respects Retry-After, isolates targets, grows after failure and resets on success',()=>{
  let now=0;
  const guard=new RequestBackoff(()=>now,()=>0,5);
  guard.failure('a',new RequestFailure('HTTP 503',503,'120'));
  assert.throws(()=>guard.assertReady('a'),{name:'BackoffError'});
  guard.assertReady('b');
  now=120000;guard.assertReady('a');
  guard.failure('a',new RequestFailure('HTTP 503',503));
  now+=119999;assert.throws(()=>guard.assertReady('a'),{name:'BackoffError'});
  now++;guard.assertReady('a');guard.success('a');
  guard.failure('a',new RequestFailure('HTTP 503',503));now+=60000;guard.assertReady('a');
  guard.failure('b',new RequestFailure('HTTP 403',403));assert.throws(()=>guard.assertReady('b'),{name:'BackoffError'});
  guard.failure('c',new RequestFailure('HTTP 404',404));assert.throws(()=>guard.assertReady('c'),{name:'BackoffError'});
  now+=300000;guard.assertReady('c');
  guard.failure('d',new DOMException('cancelled','AbortError'));guard.assertReady('d');
  assert.equal(retryAfterMs('Thu, 01 Jan 1970 00:01:00 GMT',0),60000);
  assert.equal(retryAfterMs('invalid',0),0);
});
test('cache retains validators for stale data without counting stale access as a hit',()=>{
  let now=0;const cache=new ResourceCache(2,200,()=>now);
  cache.set('feed',{validatedAt:0,etag:'x'},1800,50);
  assert.equal(cache.get('feed',e=>now-e.validatedAt<180).etag,'x');
  now=181;assert.equal(cache.get('feed',e=>now-e.validatedAt<180),undefined);
  assert.equal(cache.peek('feed').etag,'x');
  assert.deepEqual(cache.metrics,{hits:1,misses:1});
  now=1801;assert.equal(cache.peek('feed'),undefined);
});
test('diagnostic categorization distinguishes blocks, missing prices and backoff without leaking text',()=>{
  assert.equal(classifyDiagnosticError('Amazon ha richiesto una verifica anti-bot').category,'blocked');
  assert.equal(classifyDiagnosticError('Prezzo non leggibile').category,'price_unavailable');
  assert.equal(classifyDiagnosticError('Aggiornamento sospeso temporaneamente; riprova tra 60 s.').category,'backoff');
  assert.equal(classifyDiagnosticError('HTTP 503').httpStatus,503);
  assert.equal(classifyDiagnosticError('Il feed RSS non contiene XML valido.').category,'invalid_feed');
});
test('native 503 cooldown suppresses actual calls and Android conditional feed reuses 304',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  let calls=0, conditional=0, parsed=0;
  const node={localName:'rss',children:[]};
  globalThis.DOMParser=class{parseFromString(){parsed++;return {documentElement:node,querySelector:()=>null,getElementsByTagName:()=>[]};}};
  const deliver=(id,payload)=>queueMicrotask(()=>window.__sfogliaNativeCallback(id,JSON.stringify(payload)));
  globalThis.window={SfogliaNative:{
    fetchUrl(id,url){calls++;deliver(id,url.includes('fail')?{ok:false,status:503,retryAfter:'120'}:{ok:true,text:'<rss/>',etag:'"v1"',lastModified:'date',finalUrl:url});},
    fetchUrlConditional(id,url,accept,etag,lastModified){conditional++;assert.equal(etag,'"v1"');assert.equal(lastModified,'date');deliver(id,{ok:true,status:304,notModified:true});}
  }};
  try{
    const {nativeFetchText,fetchBatchFeeds,getTemporaryNetworkCacheMetrics}=await server.ssrLoadModule('/src/lib/clientRss.ts');
    await assert.rejects(nativeFetchText('https://example.com/fail','text/xml'),/HTTP 503/);
    await assert.rejects(nativeFetchText('https://example.com/fail','text/xml'),{name:'BackoffError'});
    assert.equal(calls,1);
    const feed={id:'a',url:'https://example.com/feed',siteUrl:'https://example.com',category:'News',name:'Test',faviconUrl:''};
    assert.equal((await fetchBatchFeeds([feed],false)).feedStatuses[0].ok,true);
    assert.equal((await fetchBatchFeeds([feed],false)).feedStatuses[0].ok,true);
    assert.equal((await fetchBatchFeeds([feed],true)).feedStatuses[0].ok,true);
    assert.equal(calls,2);assert.equal(conditional,1);assert.equal(parsed,1);
    assert.deepEqual({...getTemporaryNetworkCacheMetrics().feeds,estimatedBytes:0},{entries:1,estimatedBytes:0,hits:1,misses:1});
    const {getDiagnosticCounters}=await server.ssrLoadModule('/src/lib/diagnosticCounters.ts');
    assert.equal(getDiagnosticCounters().backoffSkips,1);
    assert.equal(getDiagnosticCounters().conditionalReuses,1);
    assert.equal(getDiagnosticCounters().forcedCacheBypasses,1);
  }finally{delete globalThis.DOMParser;delete globalThis.window;await server.close();}
});
