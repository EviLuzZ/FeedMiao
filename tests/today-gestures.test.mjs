import test from 'node:test';
import assert from 'node:assert/strict';
import { lockGestureAxis, swipeAction, sanitizeHiddenKeys, loadHiddenArticleKeys, saveHiddenArticleKeys } from '../src/lib/articleGestures.ts';
import { summarizeTodayReading } from '../src/lib/readingStatsPresentation.ts';
import { buildDigestSnapshot, loadLatestDigest, rememberLatestDigest, DIGEST_SAVED_EVENT } from '../src/lib/digestNotification.ts';
import { dispatchDailyDigestNotification } from '../src/lib/readerTools.ts';
import { loadDashboardPrefs } from '../src/lib/dashboardPrefs.ts';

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
test('dashboard changes retain existing visibility/order preferences and insert digest after highlights',()=>{
  withWindow(values => {
    values.set('feedmiao_v2_dashboard_prefs',JSON.stringify({visibleSections:{stats:false,shortcuts:false},sectionOrder:['shortcuts','highlights','stats','social','drops','continueReading']}));
    const prefs=loadDashboardPrefs();
    assert.equal(prefs.visibleSections.stats,false);
    assert.equal(prefs.visibleSections.shortcuts,false);
    assert.equal(prefs.visibleSections.digest,true);
    assert.deepEqual(prefs.sectionOrder,['shortcuts','highlights','digest','stats','social','drops','continueReading']);
  });
});
test('native archive is saved after successful post, retrieved without consuming a click and reset with local data', async()=>{
  const {readFile}=await import('node:fs/promises');
  const native=await readFile(new URL('../android/app/src/main/java/app/sfoglia/rss/MainActivity.java', import.meta.url),'utf8');
  assert.match(native,/boolean sent = postWatchFriendlyNotification[\s\S]*?if \(sent\)[\s\S]*?putString\(LAST_DIGEST_KEY, payload\.toString\(\)\)/);
  assert.match(native,/public String readLatestDigest\(\)[\s\S]*?getString\(LAST_DIGEST_KEY, ""\)/);
  assert.match(native,/getSharedPreferences\(DIGEST_HISTORY_PREFS, Context\.MODE_PRIVATE\)\.edit\(\)\.clear\(\)\.commit\(\)/);
});
