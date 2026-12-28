import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

test('initial window, keyboard target, accessible fallback, manual/lazy covers and native bridge request budget',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try{
    const {WindowedGrid}=await server.ssrLoadModule('/src/components/WindowedGrid.tsx');
    const {ArticleCover}=await server.ssrLoadModule('/src/components/ArticleCover.tsx');
    const items=Array.from({length:240},(_,i)=>'article-'+i);
    const props={items,itemKey:i=>i,renderItem:i=>React.createElement('article',{key:i},i),gridClassName:'grid',estimatedRowHeight:120};
    globalThis.IntersectionObserver=class {};
    // Simulates observer availability, not actual browser scrolling.
    const initial=renderToStaticMarkup(React.createElement(WindowedGrid,props));
    assert.equal((initial.match(/<article>/g)||[]).length,12);
    const focused=renderToStaticMarkup(React.createElement(WindowedGrid,{...props,focusIndex:180}));
    assert.equal((focused.match(/<article>/g)||[]).length,24);
    delete globalThis.IntersectionObserver;
    const fallback=renderToStaticMarkup(React.createElement(WindowedGrid,props));
    assert.equal((fallback.match(/<article>/g)||[]).length,240);
    const common={className:'cover',title:'Test',link:'https://example.com/a',fallback:'Nessuna immagine'};
    for(const settings of [{src:'https://example.com/p.jpg',autoLoad:false},{autoLoad:true,allowDiscovery:true}]){
      const html=renderToStaticMarkup(React.createElement(ArticleCover,{...common,...settings}));
      assert.ok(html.includes('Carica immagine'));
      assert.ok(!html.includes('<img'));
    }
    const auto=renderToStaticMarkup(React.createElement(ArticleCover,{...common,src:'https://example.com/p.jpg',autoLoad:true}));
    assert.ok(auto.includes('loading="lazy"'));
    const {nativeFetchText}=await server.ssrLoadModule('/src/lib/clientRss.ts');
    let calls=0,active=0,peak=0;
    globalThis.window={SfogliaNative:{fetchUrl(id,url){
      calls++;peak=Math.max(peak,++active);
      setTimeout(()=>{active--;window.__sfogliaNativeCallback(id,JSON.stringify({ok:true,text:url,finalUrl:url}));},5);
    }}};
    const requests=Array.from({length:30},(_,i)=>nativeFetchText('https://example.com/'+(i%10),'text/html'));
    assert.equal((await Promise.all(requests)).length,30);
    assert.equal(calls,10);
    assert.equal(peak,3);
  }finally{
    delete globalThis.IntersectionObserver;delete globalThis.window;
    await server.close();
  }
});

test('replayed older Amazon readings do not duplicate price history or throw on invalid timestamps',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try {
    const {appendPricePoint}=await server.ssrLoadModule('/src/lib/amazon.ts');
    const original=[
      {price:100,recordedAt:'2026-12-27T09:00:00.000Z',source:'auto'},
      {price:90,recordedAt:'2026-12-27T10:00:00.000Z',source:'auto'}
    ];
    assert.deepEqual(appendPricePoint(original,100,'auto','2026-12-27T09:00:00.000Z'),original);
    assert.deepEqual(appendPricePoint(original,90,'auto','2026-12-27T10:10:00.000Z'),original);
    assert.equal(appendPricePoint(original,85,'manual','2026-12-27T10:15:00.000Z').length,3);
    assert.doesNotThrow(()=>appendPricePoint(original,80,'manual',1e20));
  } finally {await server.close();}
});
