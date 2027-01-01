import test from 'node:test';
import assert from 'node:assert/strict';
import { lockGestureAxis, swipeAction, sanitizeHiddenKeys, loadHiddenArticleKeys, saveHiddenArticleKeys } from '../src/lib/articleGestures.ts';
import { summarizeTodayReading } from '../src/lib/readingStatsPresentation.ts';
import { buildDigestSnapshot, loadLatestDigest, rememberLatestDigest, DIGEST_SAVED_EVENT } from '../src/lib/digestNotification.ts';
import { dispatchDailyDigestNotification } from '../src/lib/readerTools.ts';
import { loadDashboardPrefs, saveDashboardPrefs, moveDashboardSection, moveDashboardPlatform, summarizeTodayNews, DEFAULT_DASHBOARD_ORDER } from '../src/lib/dashboardPrefs.ts';
import { mergeYouTubeVideos } from '../src/lib/youtube.ts';

const today = new Date(2026, 11, 27, 16, 0);
const snap = (time, scheduled = true) => buildDigestSnapshot([{articleKey:'a',feedId:'rss',title:'Notizia',link:'https://example.com/news',sourceName:'Fonte',category:'Generale'}], 5, scheduled, time);
const withWindow = (fn, bridge = {}) => {
  const values = new Map(), events = [];
  globalThis.window = {
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key,v) => values.set(key,v), removeItem: key => values.delete(key) },
    SfogliaNative: bridge, dispatchEvent: event => events.push(event)
  };
  try { fn(values,events); } finally { delete globalThis.window; }
};

test('gesture classification avoids scroll, tap, diagonal, cancelled and short swipes', () => {
  assert.equal(lockGestureAxis(4,4),null);
  assert.equal(lockGestureAxis(25,60),'y');
  assert.equal(lockGestureAxis(45,40),'y');
  assert.equal(lockGestureAxis(100,30),'x');
  assert.equal(lockGestureAxis(-100,30),'x');
  assert.equal(swipeAction(71,'x'),null);
  assert.equal(swipeAction(-71,'x'),null);
  assert.equal(swipeAction(200,'y'),null);
  assert.equal(swipeAction(200,'x',true),null);
  assert.equal(swipeAction(72,'x'),'read');
  assert.equal(swipeAction(-72,'x'),'save');
});
test('hidden articles are bounded, deduplicated and restorable without deleting saved data',()=>{
  withWindow(values => {
    values.set('feedmiao_saved_articles_v1','[{"articleKey":"a"}]');
    saveHiddenArticleKeys(['a','b','a','',12]);
    assert.deepEqual(loadHiddenArticleKeys(),['a','b']);
    saveHiddenArticleKeys([]);
    assert.deepEqual(loadHiddenArticleKeys(),[]);
    assert.equal(values.get('feedmiao_saved_articles_v1'),'[{"articleKey":"a"}]');
    assert.equal(sanitizeHiddenKeys(Array.from({length:2100},(_,i)=>'a'+i)).length,2000);
    values.set('feedmiao_hidden_article_keys_v1','invalid JSON');
    assert.deepEqual(loadHiddenArticleKeys(),[]);
  });
});
test('today stats use local day, unique articles, total valid elapsed sessions and reject future entries',()=>{
  const sessions = [
    {articleKey:'a',startedAt:new Date(2026,11,27,9).toISOString(),durationSec:57},
    {articleKey:'a',startedAt:new Date(2026,11,27,10).toISOString(),durationSec:60},
    {articleKey:'b',startedAt:new Date(2026,11,27,11).toISOString(),durationSec:300},
    {articleKey:'c',startedAt:new Date(2026,11,26,23,59).toISOString(),durationSec:900},
    {articleKey:'d',startedAt:new Date(2026,11,27,17).toISOString(),durationSec:30},
    {articleKey:'e',startedAt:'invalid',durationSec:30},
  ];
  assert.deepEqual(summarizeTodayReading(sessions,today),{articles:2,seconds:417});
  assert.deepEqual(summarizeTodayReading([],today),{articles:0,seconds:0});
});
test('digest survives app restart and an older notification cannot overwrite a newer digest',()=>{
  let native = null;
  withWindow((values, events) => {
    const first = snap(today.getTime());
    rememberLatestDigest(first);
    assert.deepEqual(loadLatestDigest(),first);
    assert.equal(events.at(-1).type,DIGEST_SAVED_EVENT);
    native = snap(today.getTime()+60_000,false);
    assert.deepEqual(loadLatestDigest(),native);
    rememberLatestDigest(first);
    assert.deepEqual(loadLatestDigest(),native);
    assert.equal(events.length,1);
    rememberLatestDigest(native);
    assert.deepEqual(JSON.parse(values.get('feedmiao_last_digest_v1')),native);
    native = null;
    assert.equal(loadLatestDigest().scheduled,false);
  }, {readLatestDigest:()=> native ? JSON.stringify(native) : ''});
});
test('only successful native delivery becomes the latest digest',()=>{
  let allowed = false;
  withWindow(() => {
    const articles = snap(today.getTime()).items;
    assert.equal(dispatchDailyDigestNotification(articles,5),false);
    assert.equal(loadLatestDigest(),null);
    allowed = true;
    assert.equal(dispatchDailyDigestNotification(articles,5),true);
    assert.equal(loadLatestDigest().items[0].title,'Notizia');
  }, {showDigestNotification:()=>allowed});
});
test('compact dashboard migrates content visibility and resets legacy layout, persisting new order',()=>{
  withWindow(values => {
    values.set('feedmiao_v2_dashboard_prefs',JSON.stringify({visibleSections:{stats:false,shortcuts:false,highlights:true,continueReading:true},sectionOrder:['shortcuts','highlights','stats','social','drops','continueReading']}));
    const prefs=loadDashboardPrefs();
    assert.equal(prefs.visibleSections.unread,false);
    assert.equal(prefs.visibleSections.shortcuts,false);
    assert.equal(prefs.visibleSections.digest,true);
    assert.equal(prefs.visibleSections.continueReading,true);
    assert.deepEqual(prefs.sectionOrder,DEFAULT_DASHBOARD_ORDER);
    const reordered=moveDashboardPlatform(moveDashboardSection(prefs,'highlights',-1),'youtube',-1);
    saveDashboardPrefs(reordered);
    assert.deepEqual(loadDashboardPrefs(),reordered);
    assert.equal(reordered.platformOrder[1],'youtube');
    assert.equal(reordered.sectionOrder[2],'highlights');
  });
});
const art = (n,platform='rss',title='News '+n) => ({
  articleKey:platform+':'+n, feedId:platform, title,
  sourceName:platform, excerpt:'', link:'https://example.com/'+platform+'/'+n,
  publishedAt:new Date(2026,11,27,10,0,n).toISOString()
});
test('Oggi selects five distinct unread highlights, prioritizes followed keywords and represents active platforms',()=>{
  const rss = Array.from({length:50},(_,n)=>art(n));
  const tag=art(1,'telegram','Tecnologia AI');
  const video=art(2,'youtube');
  const summary=summarizeTodayNews({rss,telegram:[tag,{...tag,articleKey:'copy'}],youtube:[video]},new Set(['rss:49']),['AI']);
  assert.deepEqual(summary.counts,{rss:49,telegram:1,youtube:1});
  assert.equal(summary.unreadCount,51);
  assert.equal(summary.highlights.length,5);
  assert.equal(summary.highlights[0].article.articleKey,tag.articleKey);
  assert.equal(summary.highlights.some(i=>i.article.articleKey===video.articleKey),true);
  assert.equal(summary.highlights.some(i=>i.article.articleKey==='rss:49'),false);
  assert.equal(new Set(summary.highlights.map(i=>i.article.articleKey)).size,5);
});
test('Oggi never pads the five highlights with old/read entries when fewer are available',()=>{
  const summary=summarizeTodayNews({rss:[art(1),art(2)],telegram:[],youtube:[]},new Set(['rss:1']),[]);
  assert.deepEqual(summary.highlights.map(i=>i.article.articleKey),['rss:2']);
  assert.equal(summarizeTodayNews({rss:[],telegram:[],youtube:[]},new Set(),[]).highlights.length,0);
});
test('YouTube refresh keeps videos from temporarily failing channels and drops disabled sources',()=>{
  const cached=['ok','failed','disabled'].map(channelId=>({videoId:channelId,channelId,title:channelId,publishedAt:'2026-12-26T12:00:00Z'}));
  const incoming={...art(5),feedId:'ok',link:'https://www.youtube.com/watch?v=abc12345678'};
  const merged=mergeYouTubeVideos(cached,[incoming],['ok','failed'],['failed']);
  assert.deepEqual(merged.map(v=>v.videoId),['abc12345678','failed']);
  assert.equal(merged[0].thumbnailUrl,'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg');
});
test('native archive is saved after successful post, retrieved without consuming a click and reset with local data', async()=>{
  const {readFile}=await import('node:fs/promises');
  const native=await readFile(new URL('../android/app/src/main/java/app/sfoglia/rss/MainActivity.java', import.meta.url),'utf8');
  assert.match(native,/boolean sent = postWatchFriendlyNotification[\s\S]*?if \(sent\)[\s\S]*?putString\(LAST_DIGEST_KEY, payload\.toString\(\)\)/);
  assert.match(native,/public String readLatestDigest\(\)[\s\S]*?getString\(LAST_DIGEST_KEY, ""\)/);
  assert.match(native,/getSharedPreferences\(DIGEST_HISTORY_PREFS, Context\.MODE_PRIVATE\)\.edit\(\)\.clear\(\)\.commit\(\)/);
});
