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

test('unified RSS feed identifies its source by the site favicon or initial, without an RSS glyph in the card',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  try {
    const {UnifiedFeedView}=await server.ssrLoadModule('/src/components/UnifiedFeedView.tsx');
    const article=(kind,name)=>({id:kind,articleKey:kind,feedId:kind,title:'Article '+kind,
      link:'https://example.com/'+kind,sourceName:name,sourceUrl:'https://example.com',
      faviconUrl:'https://example.com/favicon.png',category:'News',author:'',publishedAt:'2026-12-29T10:00:00Z',
      excerpt:'Text',paragraphs:['Text'],imageUrl:'',readMinutes:1});
    const names={rss:'DDay.it',telegram:'Telegram Test',youtube:'YouTube Test'};
    const clusters=Object.entries(names).map(([platform,name])=>({platform,primary:article(platform,name),related:[]}));
    const no=()=>{};
    const props={model:{clusters,unreadKeys:[]},visibleCount:3,onLoadMore:no,focusedIndex:-1,
      availableCategories:['News'],selectedCategory:'Tutti',onSelectCategory:no,selectedSource:null,sources:[{id:'rss',name:'DDay.it',category:'News',platform:'rss'}],onSelectSource:no,onClearSelectedSource:no,
      unreadOnly:false,onToggleUnreadOnly:no,groupDuplicates:false,onToggleGroupDuplicates:no,platformFilter:'all',
      onChangePlatformFilter:no,order:'recent',onChangeOrder:no,onHideArticle:no,savedKeySet:new Set(),readKeySet:new Set(),
      loading:false,onRefresh:no,onOpenSearch:no,onOpenArticle:no,onToggleSave:no,onMarkAllRead:no,onToggleRead:no,
      onSwipeRead:no,swipedReadCount:0,onRestoreSwipedRead:no,onArticleActions:no,hiddenCount:0,onRestoreHidden:no};
    const cards=renderToStaticMarkup(React.createElement(UnifiedFeedView,props)).match(/<article\b[\s\S]*?<\/article>/g);
    assert.equal(cards?.length,3);
    assert.match(renderToStaticMarkup(React.createElement(UnifiedFeedView,props)),/<option value="source:rss:rss">[^<]*DDay\.it<\/option>/);
    assert.doesNotMatch(cards[0],/aria-label="RSS"|lucide-rss/);
    assert.match(cards[0],/DDay\.it/);
    assert.match(cards[0],/favicon\.png|>D<\/span>/);
    assert.doesNotMatch(cards[1],/aria-label="RSS"/);
    assert.match(cards[1],/lucide-send/);
    assert.doesNotMatch(cards[2],/aria-label="RSS"/);
    assert.match(cards[2],/lucide-play/);
    const missing={...props,model:{clusters:[{...clusters[0],primary:{...clusters[0].primary,faviconUrl:''}}],unreadKeys:[]}};
    const missingHtml=renderToStaticMarkup(React.createElement(UnifiedFeedView,missing));
    const missingCard=missingHtml.match(/<article\b[\s\S]*?<\/article>/)?.[0];
    assert.match(missingCard,/>D<\/span>/);
    assert.doesNotMatch(missingCard,/aria-label="RSS"|lucide-rss/);
    const noCover={...missing,model:{clusters:[{...clusters[0],primary:{...clusters[0].primary,link:'',imageUrl:''}}],unreadKeys:[]}};
    const noCoverCard=renderToStaticMarkup(React.createElement(UnifiedFeedView,noCover)).match(/<article\b[\s\S]*?<\/article>/)?.[0];
    assert.match(noCoverCard,/lucide-image-off/);
    assert.doesNotMatch(noCoverCard,/aria-label="RSS"|lucide-rss/);
    assert.match(missingHtml,/<button[^>]*>[^]*?lucide-rss/); // RSS filter remains available.
  } finally {await server.close();}
});
