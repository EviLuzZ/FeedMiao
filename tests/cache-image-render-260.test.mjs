import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

test('remounted covers suppress a failed source while leaving explicit retry available; healthy covers remain lazy',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  try{
    const {ArticleCover}=await server.ssrLoadModule('/src/components/ArticleCover.tsx');
    const {imageFailureCache}=await server.ssrLoadModule('/src/lib/imageFailureCache.ts');
    const common={className:'cover',title:'Test',link:'https://example.com/a',autoLoad:true,allowDiscovery:true,fallback:'Nessuna immagine',src:'https://example.com/p.jpg'};
    const render=props=>renderToStaticMarkup(React.createElement(ArticleCover,props));
    assert.match(render(common),/loading="lazy"/);
    imageFailureCache.failed(common.src);
    const remounted=render(common);
    assert.doesNotMatch(remounted,/<img/);assert.match(remounted,/Riprova/);
    imageFailureCache.retry(common.src);
    assert.match(render(common),/<img/);
    assert.doesNotMatch(render({...common,autoLoad:false}),/<img/);
  }finally{await server.close();}
});

test('web metadata lookups share API requests, reuse candidates, respect failures and never send offline requests',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  const original=globalThis.fetch,descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  let online=true,calls=0;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{get onLine(){return online;}}});
  globalThis.window={};
  globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({imageCandidates:['https://example.com/a.jpg','https://example.com/b.jpg']}),{headers:{'Content-Type':'application/json'}});};
  try{
    const {fetchArticleOgImage,clearTemporaryNetworkCaches,getTemporaryNetworkCacheMetrics}=await server.ssrLoadModule('/src/lib/clientRss.ts');
    const {imageFailureCache}=await server.ssrLoadModule('/src/lib/imageFailureCache.ts');
    const link='https://example.com/story';
    const results=await Promise.all(Array.from({length:15},()=>fetchArticleOgImage(link,undefined,[],true)));
    assert.equal(calls,1);assert.ok(results.every(r=>r.url==='https://example.com/a.jpg'));
    imageFailureCache.failed('https://example.com/a.jpg');
    assert.equal((await fetchArticleOgImage(link,undefined,[],true)).url,'https://example.com/b.jpg');assert.equal(calls,1);
    online=false;assert.equal((await fetchArticleOgImage('https://example.com/other',undefined,[],true)).status,'deferred');assert.equal(calls,1);
    online=true;assert.equal((await fetchArticleOgImage('https://example.com/other',undefined,[],true)).url,'https://example.com/b.jpg');assert.equal(calls,2);
    assert.ok(getTemporaryNetworkCacheMetrics().covers.entries>0);
    clearTemporaryNetworkCaches();assert.equal(getTemporaryNetworkCacheMetrics().covers.entries,0);assert.equal(getTemporaryNetworkCacheMetrics().imageFailures.entries,0);
  }finally{globalThis.fetch=original;if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;delete globalThis.window;await server.close();}
});
