import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDigestSnapshot, parseDigestSnapshot, sanitizeDigestSnapshot,
  resolveDigestArticle, consumePendingNativeDigest, DIGEST_OPEN_EVENT,
} from '../src/lib/digestNotification.ts';
import { dispatchDailyDigestNotification } from '../src/lib/readerTools.ts';

const now = Date.parse('2026-12-27T18:30:00Z');
const article = (i, overrides={}) => ({
  id: 'a'+i, articleKey: 'key'+i, feedId: 'rss', title: 'Notizia '+i,
  link: 'https://example.com/news/'+i, sourceName: 'Fonte', sourceUrl: 'https://example.com',
  faviconUrl: '', category: 'Tecnologia', author: '', publishedAt: new Date(now-i*60_000).toISOString(),
  excerpt: 'Anteprima '+i, paragraphs: ['Testo'], imageUrl: '', readMinutes: 2, ...overrides,
});

test('digest snapshot preserves notification order and selected articles, including all 10', () => {
  const articles = Array.from({length:12},(_,i)=>article(i));
  for (const limit of [3,5,8,10]) {
    const snapshot = buildDigestSnapshot(articles,limit,true,now);
    assert.deepEqual(snapshot.items.map(a=>a.articleKey),articles.slice(0,limit).map(a=>a.articleKey));
    assert.deepEqual(parseDigestSnapshot(JSON.stringify(snapshot)),snapshot);
    assert.equal(snapshot.createdAt,now);
    assert.equal(snapshot.scheduled,true);
  }
});
test('unsafe links, duplicate links, malformed and oversized payloads are rejected',()=>{
  const snapshot = buildDigestSnapshot([
    article(1,{link:'javascript:alert(1)'}),article(2),article(3,{link:article(2).link}),article(4),
  ],5,false,now);
  assert.deepEqual(snapshot.items.map(a=>a.articleKey),['key2','key4']);
  assert.equal(parseDigestSnapshot('not JSON'),null);
  assert.equal(parseDigestSnapshot('x'.repeat(100001)),null);
  assert.equal(sanitizeDigestSnapshot({...snapshot,items:[{title:'Bad',link:'file:///private'}]}),null);
  assert.equal(sanitizeDigestSnapshot({...snapshot,createdAt:NaN}),null);
});
test('background snapshot articles open without refreshing or requiring a cached article',()=>{
  const snapshot=buildDigestSnapshot([article(1)],5,true,now);
  const item=snapshot.items[0];
  const fallback=resolveDigestArticle(item,[]);
  assert.equal(fallback.articleKey,item.articleKey);
  assert.equal(fallback.link,item.link);
  assert.equal(fallback.excerpt,item.excerpt);
  const cached=article(1);
  assert.equal(resolveDigestArticle(item,[cached]),cached);
  assert.equal(resolveDigestArticle(item,[article(2,{link:item.link})]).link,item.link);
});
test('the native bridge receives complete snapshot for both preview and scheduled notification',()=>{
  const calls=[];
  globalThis.window={SfogliaNative:{showDigestNotification:(...args)=>{calls.push(args);return true;}}};
  try {
    const articles=Array.from({length:8},(_,i)=>article(i));
    assert.equal(dispatchDailyDigestNotification(articles,8,false),true);
    assert.equal(dispatchDailyDigestNotification(articles,5,true),true);
    assert.equal(calls.length,2);
    assert.equal(calls[0][3],false);
    assert.equal(calls[1][3],true);
    assert.equal(parseDigestSnapshot(calls[0][2]).items.length,8);
    assert.equal(parseDigestSnapshot(calls[1][2]).items.length,5);
    assert.match(calls[0][0],/Anteprima/);
    assert.match(calls[1][0],/Riepilogo del giorno/);
  } finally {delete globalThis.window;}
});
test('native notification click payload is consumed only once and can be retrieved before articles load',()=>{
  let pending=JSON.stringify(buildDigestSnapshot([article(1)],5,true,now));
  globalThis.window={SfogliaNative:{consumePendingDigest:()=>{const result=pending;pending='';return result;}}};
  try {
    assert.equal(consumePendingNativeDigest().items[0].link,article(1).link);
    assert.equal(consumePendingNativeDigest(),null);
  } finally {delete globalThis.window;}
});
test('click on browser digest notification opens identical snapshot',()=>{
  let notification, event;
  const OriginalNotification=globalThis.Notification;
  globalThis.window={focus:()=>{},dispatchEvent:(e)=>{event=e;}};
  globalThis.Notification=class {
    static permission='granted';
    constructor(title,options){this.title=title;this.options=options;notification=this;}
    close(){}
  };
  try {
    assert.equal(dispatchDailyDigestNotification([article(2),article(3)],5),true);
    notification.onclick();
    assert.equal(event.type,DIGEST_OPEN_EVENT);
    assert.deepEqual(event.detail.items.map(a=>a.articleKey),['key2','key3']);
  } finally {delete globalThis.window;if(OriginalNotification===undefined)delete globalThis.Notification;else globalThis.Notification=OriginalNotification;}
});
test('native digest route is wired for cold and warm starts and the worker passes full payload',async()=>{
  const {readFile}=await import('node:fs/promises');
  const native=await readFile(new URL('../android/app/src/main/java/app/sfoglia/rss/MainActivity.java',import.meta.url),'utf8');
  const worker=await readFile(new URL('../android/app/src/main/java/app/sfoglia/rss/BackgroundCheckJobService.java',import.meta.url),'utf8');
  assert.match(native,/captureDigestIntent\(getIntent\(\), false\)/);
  assert.match(native,/captureDigestIntent\(intent, true\)/);
  assert.match(native,/openIntent\.setAction\(ACTION_OPEN_DIGEST\)/);
  assert.match(native,/openIntent\.putExtra\(EXTRA_DIGEST_PAYLOAD, digestPayload\)/);
  assert.match(native,/pendingDigestJson\.getAndSet\(null\)/);
  assert.match(worker,/showScheduledDigest\(context, title, body\.toString\(\), snapshot\.toString\(\)\)/);
});
