import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {alternateFeedSlash,tryFeedSlash,InvalidRssEndpoint} from '../src/lib/feedUrl.ts';
import {mergeReadingSync,normalizeReadingSync,packReadingSync,unpackReadingSync} from '../src/lib/readingStatsSync.ts';
import {encodeCloudPreferenceEnvelope,decodeCloudReading,decodeCloudToday,MAX_CLOUD_PALETTE_JSON} from '../src/lib/cloudPreferenceExtras.ts';
import {saveExport} from '../src/lib/saveExport.ts';
const session=(id,startedAt='2026-12-29T10:00:00.000Z',durationSec=20)=>({id,articleKey:'article-'+id,title:'Titolo',feedId:'feed',sourceName:'Fonte',category:'News',durationSec,startedAt,via:'drawer'});
const state=(sessions,clearedAt=0)=>({schema:1,clearedAt,sessions});
test('RSS tries exact path first, then one slash variant only after missing or malformed response',async()=>{
  const seen=[]; const url='https://example.com/feed?a=1';
  const result=await tryFeedSlash(url,async u=>{seen.push(u);if(u===url)throw new InvalidRssEndpoint();return 'RSS';});
  assert.equal(result,'RSS');assert.deepEqual(seen,[url,'https://example.com/feed/?a=1']);
  assert.equal(alternateFeedSlash('https://example.com/'),undefined);
  assert.equal(alternateFeedSlash('https://example.com/feed/#fragment'),'https://example.com/feed');
  for(const status of [403,429,503]){
    let calls=0;await assert.rejects(tryFeedSlash(url,async()=>{calls++;throw Object.assign(new Error('HTTP '+status),{status});}));assert.equal(calls,1);
  }
  let calls=0; await tryFeedSlash(url,async()=>{calls++;return true});assert.equal(calls,1);
});
test('reading stats merge deduplicates, preserves newer sessions and cannot resurrect deleted history',()=>{
  const a=state([session('same'),session('local')]);const b=state([session('same',undefined,30),session('remote','2026-12-30T00:00:00.000Z')]);
  const merged=mergeReadingSync(a,b);assert.equal(merged.sessions.length,3);assert.equal(merged.sessions.find(s=>s.id==='same').durationSec,30);
  assert.deepEqual(mergeReadingSync(a,b),mergeReadingSync(b,a));
  assert.deepEqual(mergeReadingSync(merged,merged),merged);
  const cleared=mergeReadingSync(merged,state([],Date.parse('2026-12-29T12:00:00Z')));
  assert.deepEqual(cleared.sessions.map(s=>s.id),['remote']);
  assert.deepEqual(mergeReadingSync(cleared,a),cleared);
  assert.deepEqual(unpackReadingSync(packReadingSync(cleared)),cleared);
  assert.equal(normalizeReadingSync({schema:1,clearedAt:NaN,sessions:[]}),undefined);
});
test('reading cloud envelope keeps recent sessions within deployed byte limit and preserves layout and marker',()=>{
  const sessions=Array.from({length:500},(_,i)=>({...session(String(i),new Date(Date.UTC(2026,11,29,0,i)).toISOString()),title:'📰'.repeat(120),articleKey:'x'.repeat(200),sourceName:'è'.repeat(120)}));
  const dashboard={sectionOrder:['highlights'],visibleSections:{highlights:true}};
  const json=encodeCloudPreferenceEnvelope({reading:state(sessions,1),dashboard});
  assert.ok(new TextEncoder().encode(json).length<=MAX_CLOUD_PALETTE_JSON);
  const decoded=decodeCloudReading(json);
  assert.equal(decoded.clearedAt,1);assert.ok(decoded.sessions.length>0&&decoded.sessions.length<500);
  assert.equal(decoded.sessions[0].id,'499');assert.ok(decodeCloudToday(json).dashboard);
  assert.equal(decodeCloudReading('{"palettes":[],"activeId":null}'),undefined);
});
test('Android exports only confirm after native completion and handle cancellation/errors',async()=>{
  let resolve; const pending=new Promise(r=>resolve=r);
  globalThis.window={Capacitor:{getPlatform:()=> 'android',isPluginAvailable:()=>true,Plugins:{FeedMiaoServices:{saveExport:()=>pending}}}};
  try{
    let completed=false;const result=saveExport('backup.json','{}','application/json').then(r=>{completed=true;return r});
    await Promise.resolve();assert.equal(completed,false);
    assert.equal((await saveExport('other.json','{}','application/json')).ok,false);
    resolve({saved:true});assert.equal((await result).ok,true);
    window.Capacitor.Plugins.FeedMiaoServices.saveExport=async()=>({saved:false});
    assert.equal((await saveExport('backup.json','{}','application/json')).cancelled,true);
    window.Capacitor.Plugins.FeedMiaoServices.saveExport=async()=>{throw Error('write failed')};
    assert.equal((await saveExport('backup.json','{}','application/json')).ok,false);
  }finally{delete globalThis.window;}
});
test('native write gate, UTF-8 output and privacy disclosures are present',()=>{
  const java=readFileSync('android/app/src/main/java/app/sfoglia/rss/FeedMiaoServicesPlugin.java','utf8');
  assert.match(java,/Intent.ACTION_CREATE_DOCUMENT/);assert.match(java,/getBytes\(StandardCharsets.UTF_8\)/);
  assert.ok(java.indexOf('out.write(bytes)')<java.indexOf('response.put("saved", true)'));
  const privacy=readFileSync('public/privacy.html','utf8');assert.match(privacy,/Statistiche di lettura \(titolo/);assert.match(privacy,/Reading statistics \(title/);
});
