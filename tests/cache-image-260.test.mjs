import test from 'node:test';
import assert from 'node:assert/strict';
import {CoverMetadataResolver} from '../src/lib/coverMetadata.ts';
import {CoverLookupBudget} from '../src/lib/coverRecovery.ts';
import {ImageFailureCache} from '../src/lib/imageFailureCache.ts';
import {imageDiagnosticCounters,recordCoverOutcome} from '../src/lib/diagnosticCounters.ts';

const origin='https://news.example/';
const image=origin+'cover.webp';
function fixture(max=8){
  let now=0,online=true,requests=0;
  const events=[];
  const resolver=new CoverMetadataResolver(new CoverLookupBudget(max,max,60_000,()=>now),()=>now);
  const lookup=(key,opts={})=>resolver.lookup({key,automatic:true,online:()=>online,allowed:()=>true,
    fetch:async()=>{requests++;return {urls:[image]};},record:e=>events.push(e),...opts});
  return {resolver,lookup,events,advance:ms=>{now+=ms;},offline:()=>{online=false;},online:()=>{online=true;},count:()=>requests};
}

test('20 identical requests share one transport, including queued requests; cache hits do not consume the next lookup budget',async()=>{
  const f=fixture(2);
  const results=await Promise.all(Array.from({length:20},()=>f.lookup(origin+'first')));
  assert.ok(results.every(r=>r.url===image));
  assert.equal(f.count(),1);
  assert.equal(f.events.filter(e=>e==='metadataShared').length,19);
  await f.lookup(origin+'first');
  assert.equal(f.events.filter(e=>e==='metadataCacheHit').length,1);
  assert.equal((await f.lookup(origin+'second')).status,'found');
  assert.equal((await f.lookup(origin+'third')).status,'deferred');
  assert.equal(f.count(),2);
  f.advance(60_000);assert.equal((await f.lookup(origin+'third')).status,'found');
});

test('a manual retry can revalidate missing metadata after the cooldown; automatic refresh respects the longer negative TTL',async()=>{
  const f=fixture(1),key=origin+'missing';let attempts=0;
  const missing=async(_signal,refresh)=>{attempts++;return {urls:refresh?[image]:[]};};
  assert.equal((await f.lookup(key,{fetch:missing})).status,'missing');
  f.advance(59_999);
  assert.equal((await f.lookup(key,{automatic:false,fetch:missing})).status,'missing');
  assert.equal(attempts,1);
  f.advance(1);
  assert.equal((await f.lookup(key,{fetch:missing})).status,'missing');
  assert.equal((await f.lookup(key,{automatic:false,fetch:missing})).url,image);
  assert.equal(attempts,2);
});

test('offline metadata misses are not cached and a valid cached candidate is reused without a network request',async()=>{
  const f=fixture();
  await f.lookup(origin+'cached');f.offline();
  assert.equal((await f.lookup(origin+'cached')).url,image);
  assert.equal((await f.lookup(origin+'new')).status,'deferred');
  assert.equal(f.count(),1);f.online();
  assert.equal((await f.lookup(origin+'new')).url,image);assert.equal(f.count(),2);
});

test('transient metadata errors expire after 30 seconds; canceled operations never create a negative cache',async()=>{
  const f=fixture();let calls=0;
  const fail=async()=>{calls++;return {urls:[],transient:true};};
  await f.lookup(origin+'transient',{fetch:fail});f.advance(29_999);
  await f.lookup(origin+'transient',{fetch:fail});assert.equal(calls,1);
  f.advance(1);assert.equal((await f.lookup(origin+'transient')).url,image);
  const aborter=new AbortController();aborter.abort();
  assert.equal((await f.lookup(origin+'canceled',{signal:aborter.signal})).status,'deferred');
  assert.equal((await f.lookup(origin+'canceled')).status,'found');
});

test('canceling an individual consumer does not cancel its peers; clearing during a lookup prevents stale repopulation',async()=>{
  const f=fixture();let release,started;
  const begun=new Promise(r=>{started=r;});
  const fetch=()=>new Promise(r=>{release=r;started();});
  const a=new AbortController();
  const p1=f.lookup(origin+'shared',{fetch,signal:a.signal});
  const p2=f.lookup(origin+'shared',{fetch});await begun;a.abort();
  assert.equal((await p1).status,'deferred');
  release({urls:[image]});assert.equal((await p2).url,image);
  let finish,start;
  const ready=new Promise(r=>{start=r;});
  const old=f.lookup(origin+'old',{fetch:()=>new Promise(r=>{finish=r;start();})});
  await ready;f.resolver.clear();finish({urls:[origin+'old.jpg']});
  assert.equal((await old).status,'deferred');assert.equal(f.resolver.metrics.entries,0);
  assert.equal((await f.lookup(origin+'old')).url,image);
});

test('a manual consumer joining an automatic deferred request still gets its own permitted retry',async()=>{
  const f=fixture(1);await f.lookup(origin+'used');
  const auto=f.lookup(origin+'deferred');
  const manual=f.lookup(origin+'deferred',{automatic:false});
  assert.equal((await auto).status,'deferred');assert.equal((await manual).url,image);
  assert.equal(f.count(),2);
});

test('shared negative image cache is bounded by entries and size, has a fixed TTL, ignores offline failures, and explicit retries remove the cooldown',()=>{
  let now=0;const cache=new ImageFailureCache(120_000,()=>now,2,512);
  cache.failed(origin+'a');cache.failed(origin+'b');assert.equal(cache.isBlocked(origin+'a'),true);
  cache.failed(origin+'c');assert.equal(cache.isBlocked(origin+'a'),false);assert.equal(cache.metrics.entries,2);
  cache.failed(origin+'offline',false);assert.equal(cache.isBlocked(origin+'offline'),false);
  cache.failed('https://user:pass@news.example/private');assert.equal(cache.isBlocked('https://user:pass@news.example/private'),false);
  cache.retry(origin+'b');assert.equal(cache.isBlocked(origin+'b'),false);
  now=120_000;cache.prune();assert.equal(cache.metrics.entries,0);
  cache.failed(origin+'long'+ 'x'.repeat(1000));assert.equal(cache.metrics.entries,0);
});

test('new image diagnostic counters export aggregate events, not source addresses',()=>{
  const before=imageDiagnosticCounters().totals;
  for(const event of ['metadataCacheHit','metadataRequest','metadataShared','offlineSkipped','imageCooldown'])recordCoverOutcome('https://private.example/story?token=neverexport',event);
  const after=imageDiagnosticCounters();
  for(const event of ['metadataCacheHit','metadataRequest','metadataShared','offlineSkipped','imageCooldown'])assert.equal(after.totals[event],before[event]+1);
  assert.doesNotMatch(JSON.stringify(after),/private|token|neverexport/);
});
