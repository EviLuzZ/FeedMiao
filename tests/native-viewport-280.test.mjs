import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {configureNativeViewport,RESPONSIVE_ANDROID_VIEWPORT} from '../src/lib/nativeViewport.ts';

const initial='width=device-width, initial-scale=1.0, viewport-fit=cover';
function documentFixture() {
  let value=initial, writes=0;
  const doc={querySelector(selector){assert.equal(selector,'meta[name="viewport"]');return {setAttribute(key,content){assert.equal(key,'content');value=content;writes++;}};}};
  return {doc,value:()=>value,writes:()=>writes};
}
test('Android native page magnification is locked but device-width and safe-area remain dynamic',()=>{
  for(const nativeWin of [{Capacitor:{getPlatform:()=> 'android'}},{SfogliaNative:{getInstalledAppVersion:()=> '{}'}},{Capacitor:{getPlatform:()=>{throw Error('Bridge unavailable');}},SfogliaNative:{getInstalledAppVersion:()=> '{}'}}]){
    const f=documentFixture();
    assert.equal(configureNativeViewport(nativeWin,f.doc),true);
    assert.equal(f.value(),RESPONSIVE_ANDROID_VIEWPORT);
    assert.match(f.value(),/width=device-width/);assert.match(f.value(),/initial-scale=1\.0/);
    assert.match(f.value(),/minimum-scale=1\.0/);assert.match(f.value(),/maximum-scale=1\.0/);
    assert.match(f.value(),/user-scalable=no/);assert.match(f.value(),/viewport-fit=cover/);
    assert.equal(f.writes(),1);
  }
});
test('mobile browser, desktop, iOS and unsupported bridges keep normal browser zoom',()=>{
  for(const w of [{},{Capacitor:{getPlatform:()=> 'web'}},{Capacitor:{getPlatform:()=> 'ios'}},{Capacitor:{getPlatform:()=>{throw Error('unavailable');}}}]){
    const f=documentFixture();assert.equal(configureNativeViewport(w,f.doc),false);assert.equal(f.value(),initial);assert.equal(f.writes(),0);
  }
  assert.equal(configureNativeViewport({Capacitor:{getPlatform:()=> 'android'}},{querySelector:()=>null}),false);
});
test('native WebSettings and Capacitor disable page zoom only for the main app; text-size and keyboard are untouched',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const config=JSON.parse(read('capacitor.config.json'));
  assert.equal(config.android.zoomEnabled,false);
  assert.equal(config.plugins.SystemBars.insetsHandling,'native');
  const src=read('android/app/src/main/java/app/sfoglia/rss/MainActivity.java');
  const appSettings=src.slice(src.indexOf('WebSettings appSettings = webView.getSettings();'),src.indexOf('webView.addJavascriptInterface(new SfogliaNativeBridge()'));
  for(const method of ['setSupportZoom','setBuiltInZoomControls','setDisplayZoomControls','setLoadWithOverviewMode']) assert.match(appSettings,new RegExp('appSettings\\.'+method+'\\(false\\)'));
  assert.match(appSettings,/appSettings\.setUseWideViewPort\(true\)/);
  assert.doesNotMatch(appSettings,/setTextZoom|setInitialScale|setOnTouchListener/);
  const external=src.slice(src.indexOf('WebSettings settings = webView.getSettings();'));
  assert.doesNotMatch(external,/settings\.setSupportZoom|settings\.setBuiltInZoomControls/);
  assert.match(read('index.html'),/name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"/);
  assert.match(read('src/main.tsx'),/configureNativeViewport\([\s\S]*?document\);[\s\S]*?createRoot\(/);
  const css=read('src/index.css');
  for(const size of ['sm','md','lg','xl'])assert.ok(css.includes('data-text-size="'+size+'"'));
});
