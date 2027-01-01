import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
test('ads test mode only, native slots, privacy gate',()=>{
 const js=read('src/components/AdMobSlot.tsx','utf8');
 const java=read('android/app/src/main/java/app/sfoglia/rss/FeedMiaoAdsPlugin.java','utf8');
 assert.match(js,/localStorage.getItem\(KEY\)==='true'/);
 assert.doesNotMatch(js,/hit\(b\.left\+4,b\.top\+4\)/);
 assert.match(js,/Math\.min\(20,b\.width\/4\)/);
 assert.match(java,/ca-app-pub-3940256099942544\/2247696110/);
 assert.doesNotMatch(read('src/components/ReaderDrawer.tsx','utf8'), /AdMobSlot/);
 assert.doesNotMatch(java,/feed\|today\|reader/);
 assert.match(java,/info\.canRequestAds\(\)/);
 assert.match(java,/ad\.destroy\(\)/);
 assert.match(java,/pendingPrepare\.add\(call\)/);
 assert.match(java,/app\.sfoglia\.rss\.validation/);
 assert.match(java,/Gravity\.TOP \| Gravity\.LEFT/);
 assert.match(java,/e\.view\.bringToFront\(\)/);
 assert.match(read('android/app/src/main/AndroidManifest.xml','utf8'),/NATIVE_AD_DEBUGGER_ENABLED"[^>]*android:value="false"/);
 for(const [file,place] of [['UnifiedFeedView','feed'],['TodayView','today'],['MiaoQuestView','quest']])assert.ok(read('src/components/'+file+'.tsx','utf8').includes('placement="'+place+'"'));
});
test('Android three-button opacity without consuming Capacitor insets',()=>{
 const java=read('android/app/src/main/java/app/sfoglia/rss/MainActivity.java','utf8');
 assert.match(java,/Type.tappableElement\(\)/);
 assert.match(java,/setNavigationBarColor\(parsedColor\)/);
 assert.match(java,/strip.setBackgroundColor\(navProtectionColor\)/);
});
test('notifications use durable actual deliveries and route tap to reader',()=>{
 const java=read('android/app/src/main/java/app/sfoglia/rss/MainActivity.java','utf8');
 assert.match(java,/feedmiao_delivered_article_alerts/);
 assert.match(java,/EXTRA_MAIN_WIDGET_ACTION,"open_article"/);
 assert.match(java,/putBoolean\(deliveredKey,true\).commit\(\)/);
});
