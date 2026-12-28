import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import { formatFriendlyError } from '../src/lib/statusFormatting.ts';

test('all 35 sources receive a status and native calls stay bounded, cache retains actual validation time', async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  const originalNow=Date.now;
  let now=Date.now(),calls=0,active=0,peak=0;
  globalThis.DOMParser=class{parseFromString(){return {documentElement:{localName:'rss',children:[]},querySelector:()=>null,getElementsByTagName:()=>[]};}};
  globalThis.window={SfogliaNative:{fetchUrl(id,url){calls++;active++;peak=Math.max(peak,active);queueMicrotask(()=>{active--;window.__sfogliaNativeCallback(id,JSON.stringify({ok:true,text:'<rss/>',finalUrl:url}));});}}};
  try{
    const {fetchBatchFeeds}=await server.ssrLoadModule('/src/lib/clientRss.ts');
    Date.now=()=>now;
    const feeds=Array.from({length:35},(_,i)=>({id:String(i),url:'https://example.com/feed/'+i,siteUrl:'https://example.com',name:'Feed '+i,category:'News',faviconUrl:''}));
    const result=await fetchBatchFeeds(feeds,false);
    assert.equal(calls,35);assert.ok(peak<=3);
    assert.equal(result.feedStatuses.length,35);assert.ok(result.feedStatuses.every(s=>s.ok&&!s.fromCache));
    const validated=result.feedStatuses[34].validatedAt;
    now+=60000;
    const cached=await fetchBatchFeeds([feeds[34]],false);
    assert.equal(calls,35);assert.equal(cached.feedStatuses[0].fromCache,true);
    assert.equal(cached.feedStatuses[0].validatedAt,validated);
  }finally{Date.now=originalNow;delete globalThis.DOMParser;delete globalThis.window;await server.close();}
});
test('cooldown is reported separately and does not request the site before retry time',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  let calls=0;
  globalThis.window={SfogliaNative:{fetchUrl(id){calls++;queueMicrotask(()=>window.__sfogliaNativeCallback(id,JSON.stringify({ok:false,status:403})));}}};
  try{
    const {fetchBatchFeeds}=await server.ssrLoadModule('/src/lib/clientRss.ts');
    const feed={id:'a',url:'https://example.com/denied',siteUrl:'https://example.com',name:'Denied',category:'News',faviconUrl:''};
    const first=await fetchBatchFeeds([feed],true);assert.equal(first.feedStatuses[0].error,'HTTP 403');
    const second=await fetchBatchFeeds([feed],true);assert.equal(calls,1);assert.equal(second.feedStatuses[0].ok,false);
    assert.ok(Date.parse(second.feedStatuses[0].retryAt)>Date.now());
  }finally{delete globalThis.window;await server.close();}
});
test('native timeout gets a useful user-facing message and malformed background responses cannot validate the ETag',()=>{
  assert.match(formatFriendlyError('Tempo scaduto durante il caricamento del sito.'),/troppo tempo/);
  const source=readFileSync(new URL('../android/app/src/main/java/app/sfoglia/rss/BackgroundCheckJobService.java',import.meta.url),'utf8');
  assert.ok(source.indexOf('if (items == null)')<source.indexOf('putCacheHeader(cacheHeaders, url, newEtag, newLastMod)'));
  assert.match(source,/cond\.optBoolean\("validatedRss", false\)/);
  assert.match(source,/return null; \/\/ malformed XML is not a successful check/);
});

test('native and desktop responses with wrong types cannot validate a feed or fake a 304',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  let payload;
  globalThis.window={SfogliaNative:{fetchUrl(id){queueMicrotask(()=>window.__sfogliaNativeCallback(id,JSON.stringify(payload)));}}};
  try{
    const {nativeFetchText}=await server.ssrLoadModule('/src/lib/clientRss.ts');
    let i=0;
    for(payload of [null,[],{ok:'false',text:'<rss/>'},{ok:true,notModified:'true'},{ok:true,text:2},{ok:true,status:503,text:'<rss/>'}]){
      await assert.rejects(nativeFetchText('https://example.com/invalid/'+i++,'text/xml'),/Risposta non valida/);
    }
    payload={ok:true,status:200,text:'<rss/>',finalUrl:123,etag:42};
    const valid=await nativeFetchText('https://example.com/valid','text/xml');
    assert.equal(valid.text,'<rss/>');assert.equal(valid.finalUrl,'https://example.com/valid');assert.equal(valid.etag,undefined);
    payload={ok:true,status:304,notModified:true,etag:'123'};
    assert.equal((await nativeFetchText('https://example.com/conditional','text/xml')).notModified,true);
    window.FeedMiaoDesktop={fetchUrl:async()=>({ok:'yes',text:'<rss/>'})};
    await assert.rejects(nativeFetchText('https://example.com/desktop','text/xml'),/Risposta non valida/);
  }finally{delete globalThis.window;await server.close();}
});
