import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read,existsSync} from 'node:fs';
test('Premium Alpha excludes ads in UI and Android SDK, regardless of old opt-in',()=>{
 assert.equal(existsSync('src/components/AdMobSlot.tsx'),false);
 assert.equal(existsSync('android/app/src/main/java/app/sfoglia/rss/FeedMiaoAdsPlugin.java'),false);
 const gradle=read('android/app/build.gradle','utf8');
 assert.doesNotMatch(gradle,/play-services-ads:|user-messaging-platform:/);
 assert.match(gradle,/applicationIdSuffix "\.alpha"/);
 const java=read('android/app/src/main/java/app/sfoglia/rss/MainActivity.java','utf8');
 assert.doesNotMatch(java,/FeedMiaoAdsPlugin/);
 const manifest=read('android/app/src/main/AndroidManifest.xml','utf8');
 assert.doesNotMatch(manifest,/com\.google\.android\.gms\.ads\./);
 assert.match(manifest,/AD_ID" tools:node="remove"/);
 for(const file of ['UnifiedFeedView','TodayView','ReaderDrawer','MiaoQuestView','SettingsView'])assert.doesNotMatch(read('src/components/'+file+'.tsx','utf8'),/AdMob|adAfterIndex/);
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
