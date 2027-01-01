import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EDITORIAL_REGISTRY,permissions,canFetchEditorialFeed,canUseArticle,restrictArticle,referenceDiscovery} from '../src/lib/editorialRegistry.ts';
import {loadSavedArticles} from '../src/lib/savedArticles.ts';
import {loadArchivedArticles} from '../src/lib/articleArchive.ts';
import {parseDigestSnapshot} from '../src/lib/digestNotification.ts';
const sample={id:'a',articleKey:'one',feedId:'f',title:'Titolo sintetico',link:'https://example.test/paywall/a',sourceName:'Sample',sourceUrl:'https://example.test',faviconUrl:'https://example.test/icon.png',category:'Test',author:'A',publishedAt:'2026-01-01T00:00:00Z',excerpt:'Estratto sintetico',paragraphs:['Testo sintetico'],imageUrl:'https://example.test/test.png',readMinutes:2,savedAt:'2026-01-01T00:00:00Z'};
test('41 catalog entries, no unsupported grants, unknown and lookalike domains denied',()=>{
 assert.equal(EDITORIAL_REGISTRY.length,41);
 assert.equal(new Set(EDITORIAL_REGISTRY.map(x=>x.id)).size,41);
 for(const r of EDITORIAL_REGISTRY){assert.ok(r.evidenceUrl&&r.conditions&&r.checkedAt);assert.equal(canFetchEditorialFeed(r.feedUrl),false);}
 assert.ok(Object.values(permissions(undefined)).every(x=>x===false));
 assert.equal(canUseArticle('https://www.ansa.it.example.test/news','fullText'),false);
 assert.equal(canUseArticle(sample.link,'ai'),false);
});
test('migration preserves saved and archive references, strips body and media without network',()=>{
 const store=new Map([['feedmiao_saved_articles_v1',JSON.stringify([sample])],['feedmiao_article_archive_v1',JSON.stringify([sample])]]);
 globalThis.window={localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}};
 try{
  for(const a of [loadSavedArticles()[0],loadArchivedArticles()[0],restrictArticle(sample,true)]){
   assert.equal(a.articleKey,'one');assert.equal(a.link,sample.link);assert.equal(a.title,sample.title);
   assert.equal(a.excerpt,'');assert.deepEqual(a.paragraphs,[]);assert.equal(a.imageUrl,'');
  }
  assert.ok([...store.values()].every(s=>!s.includes('Testo sintetico')&&!s.includes('test.png')));
 }finally{delete globalThis.window;}
});
test('unknown feed discovery and digest contain reference only',()=>{
 assert.equal(referenceDiscovery('https://example.test/rss').sampleCount,0);
 assert.equal(referenceDiscovery('https://example.test/rss').sampleTitle,'');
 assert.throws(()=>referenceDiscovery('javascript:alert(1)'));
 const d=parseDigestSnapshot(JSON.stringify({createdAt:Date.now(),scheduled:false,items:[sample],summary:'Testo sintetico'}));
 assert.equal(d.items[0].excerpt,'');assert.equal(d.summary,undefined);
});
test('source-level guards cover web reader, browser, advertising, native jobs and cloud',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('src/lib/clientRss.ts'),/feeds=feeds\.filter\(f=>canFetchEditorialFeed/);
 assert.match(read('src/components/ReaderDrawer.tsx'),/!canUseArticle\(article\.link, 'fullText'\)/);
 assert.match(read('src/components/ReaderDrawer.tsx'),/openEditorialBrowser/);
 assert.match(read('src/components/AdMobSlot.tsx'),/canShowBetaAd/);
 assert.match(read('src/lib/adPolicy.ts'),/\['today','quest','cards','statistics'\]/);
 assert.match(read('server.ts'),/!canUseArticle\(rawUrl,'fullText'\)/);
 assert.match(read('src/lib/cloudSync.ts'),/restrictArticle\(art,true\)/);
 assert.match(read('android/app/src/main/java/app/sfoglia/rss/BackgroundCheckJobService.java'),/EditorialPolicy\.hasApprovedFeeds\(\)/);
 assert.match(read('android/app/src/main/java/app/sfoglia/rss/MainActivity.java'),/Intent\.ACTION_VIEW/);
});
