import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GESTURE_PREFS, sanitizeGesturePreferences, loadGesturePreferences, saveGesturePreferences,
  gestureActionForDirection, configuredSwipeAction, hasSeenGestureTutorial, markGestureTutorialSeen,
  shouldOfferGestureTutorial, isTouchGestureDevice, confirmArticleGesture,
} from '../src/lib/articleGestures.ts';
import { searchSettingsCatalog } from '../src/lib/settingsPrefs.ts';

const withWindow = (fn, extra = {}) => {
  const values = new Map();
  globalThis.window = {
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key,v) => values.set(key,v) },
    ...extra,
  };
  try { fn(values); } finally { delete globalThis.window; }
};

test('gesture settings have backward-compatible defaults and persist independently of articles', () => {
  withWindow(values => {
    assert.deepEqual(loadGesturePreferences(),DEFAULT_GESTURE_PREFS);
    values.set('feedmiao_saved_articles_v1','[{"articleKey":"a"}]');
    saveGesturePreferences({enabled:false,inverted:true,haptic:true});
    assert.deepEqual(loadGesturePreferences(),{enabled:false,inverted:true,haptic:true});
    assert.equal(values.get('feedmiao_saved_articles_v1'),'[{"articleKey":"a"}]');
    values.set('feedmiao_article_gesture_prefs_v1','invalid');
    assert.deepEqual(loadGesturePreferences(), DEFAULT_GESTURE_PREFS);
    assert.deepEqual(sanitizeGesturePreferences({enabled:'false',inverted:1,haptic:null}),DEFAULT_GESTURE_PREFS);
  });
});

test('direction mapping, labels and swipe dispatch agree in normal and inverted configurations',()=>{
  const normal={...DEFAULT_GESTURE_PREFS}, inverted={...normal,inverted:true};
  for (const prefs of [normal,inverted]) {
    assert.equal(configuredSwipeAction(80,'x',false,prefs),gestureActionForDirection('right',prefs.inverted));
    assert.equal(configuredSwipeAction(-80,'x',false,prefs),gestureActionForDirection('left',prefs.inverted));
    assert.equal(configuredSwipeAction(80,'y',false,prefs),null);
    assert.equal(configuredSwipeAction(-80,'x',true,prefs),null);
    assert.equal(configuredSwipeAction(71,'x',false,prefs),null);
    assert.equal(configuredSwipeAction(-100,'x',false,{...prefs,enabled:false}),null);
  }
  assert.equal(gestureActionForDirection('right',false),'read');
  assert.equal(gestureActionForDirection('left',true),'read');
});

test('tutorial is offered once on a compatible route and never on top of another dialog',()=>{
  const base={seen:false,enabled:true,touch:true,view:'today',blocked:false};
  assert.equal(shouldOfferGestureTutorial(base),true);
  assert.equal(shouldOfferGestureTutorial({...base,view:'feed'}),true);
  for(const override of [{seen:true},{enabled:false},{touch:false},{view:'digest'},{view:'settings'},{blocked:true}]) {
    assert.equal(shouldOfferGestureTutorial({...base,...override}),false);
  }
  withWindow(()=>{
    assert.equal(hasSeenGestureTutorial(),false);
    markGestureTutorialSeen();
    assert.equal(hasSeenGestureTutorial(),true);
    assert.equal(shouldOfferGestureTutorial({...base,seen:hasSeenGestureTutorial()}),false);
  });
});

test('native haptic is opt-in and does not throw if the device cannot provide feedback',()=>{
  let count=0;
  withWindow(()=>{
    assert.equal(isTouchGestureDevice(),true);
    confirmArticleGesture(false);
    assert.equal(count,0);
    confirmArticleGesture(true);
    assert.equal(count,1);
    window.SfogliaNative.confirmArticleGesture=()=>{throw Error('unsupported');};
    assert.doesNotThrow(()=>confirmArticleGesture(true));
  },{SfogliaNative:{confirmArticleGesture:()=>count++}});
});
test('desktop widget does not display the mobile tutorial automatically',()=>{
  withWindow(()=>assert.equal(isTouchGestureDevice(),false),{FeedMiaoDesktop:{isDesktop:true},SfogliaNative:{}});
});

test('settings search locates the dedicated gesture page for Italian and technical terms',()=>{
  for (const q of ['gesti','swipe','tutorial','vibrazione','inverti']) {
    assert.ok(searchSettingsCatalog(q).some(h=>h.target==='gestures'), q);
  }
});

test('Android haptic uses system feedback and the tutorial practice is isolated from real articles',async()=>{
  const {readFile}=await import('node:fs/promises');
  const native=await readFile(new URL('../android/app/src/main/java/app/sfoglia/rss/MainActivity.java',import.meta.url),'utf8');
  assert.match(native,/public void confirmArticleGesture\(\)[\s\S]*?performHapticFeedback\(android\.view\.HapticFeedbackConstants\.CLOCK_TICK\)/);
  assert.doesNotMatch(native,/performHapticFeedback\([^;]+FLAG_IGNORE_GLOBAL_SETTING/);
  const tutorial=await readFile(new URL('../src/components/GestureTutorial.tsx',import.meta.url),'utf8');
  assert.match(tutorial,/onToggleRead=\{\(\) => practice\('read'\)\}/);
  assert.match(tutorial,/onToggleSave=\{\(\) => practice\('save'\)\}/);
  assert.match(tutorial,/onLongPress=\{\(\) => practice\('hold'\)\}/);
  assert.doesNotMatch(tutorial,/saveReadArticleKeys|saveSavedArticles|hideArticle\(/);
});
