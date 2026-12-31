import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
test('ads test mode only, native slots, privacy gate',()=>{
 const js=read('src/components/AdMobSlot.tsx','utf8');
 const java=read('android/app/src/main/java/app/sfoglia/rss/FeedMiaoAdsPlugin.java','utf8');
 assert.match(js,/localStorage.getItem\(KEY\)==='true'/);
 assert.match(java,/ca-app-pub-3940256099942544\/2247696110/);
 assert.match(java,/info.canRequestAds\(\)/);
 assert.match(java,/ad.destroy\(\)/);
 for(const [file,place] of [['UnifiedFeedView','feed'],['TodayView','today'],['ReaderDrawer','reader'],['MiaoQuestView','quest']])assert.ok(read('src/components/'+file+'.tsx','utf8').includes('placement="'+place+'"'));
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
