import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_VERSION } from '../src/lib/appInfo.ts';
import { checkGitHubUpdate, getCachedUpdateCheck } from '../src/lib/appUpdater.ts';
import { isWithinQuietHours } from '../src/lib/dashboardPrefs.ts';

const STABLE_FIXTURE = '2.9.21';
const repo = 'EviLuzZ/FeedMiao';
const asset = (version, extension = 'apk') => ({
  name: `FeedMiao-v${version}.${extension}`,
  browser_download_url: `https://github.com/${repo}/releases/download/v${version}/FeedMiao-v${version}.${extension}`,
});
const release = (version, extra = {}) => ({ tag_name: 'v' + version, assets: [asset(version)], ...extra });
const response = (data, status = 200) => new Response(JSON.stringify(data), {status});
async function withMockFetch(responses, run) {
  const original = globalThis.fetch;
  const hadWindow=typeof globalThis.window!=='undefined';
  if(!hadWindow)globalThis.window={SfogliaNative:{getInstalledAppVersion:()=>JSON.stringify({versionName:STABLE_FIXTURE})}};
  globalThis.fetch = async () => {
    assert.ok(responses.length, 'Unexpected request');
    return responses.shift();
  };
  try { await run(); assert.equal(responses.length, 0); } finally { globalThis.fetch = original; if(!hadWindow)delete globalThis.window; }
}
test('updater accepts a stable APK', async () => {
  const [major, minor, patch] = STABLE_FIXTURE.split('.').map(Number);
  const nextVersion = [major, minor, patch + 1].join('.');
  await withMockFetch([response(release(nextVersion))], async () => {
    const result = await checkGitHubUpdate(repo);
    assert.equal(result.status, 'update-available');
    assert.equal(result.release.version, nextVersion);
  });
});
test('updater ignores Windows-only, drafts and beta releases; selects latest stable APK', async () => {
  const windowsOnly = release('2.1.0', { assets: [asset('2.1.0','exe')] });
  const releases = [windowsOnly, release('3.0.0-beta.1', {prerelease:true}), release('3.0.0', {draft:true}), release('2.0.0'), release('2.0.1')];
  await withMockFetch([response(windowsOnly),response(releases)], async () => {
    const result = await checkGitHubUpdate(repo);
    assert.equal(result.status,'up-to-date');
    assert.equal(result.release.version,'2.0.1');
  });
});
test('updater does not expose a beta APK when there is no stable release', async () => {
  await withMockFetch([response({},404),response([release('3.0.0-beta.1',{prerelease:true})])], async () => {
    assert.equal((await checkGitHubUpdate(repo)).status,'no-releases');
  });
});
test('updater discards cached Windows-only release from older app', () => {
  const data = {repo,checkedAt:new Date().toISOString(),release:{tagName:'v2.1.0',version:'2.1.0',apkUrl:null}};
  globalThis.window={localStorage:{getItem:()=>JSON.stringify(data)}};
  try { assert.equal(getCachedUpdateCheck(repo),null); } finally { delete globalThis.window; }
});
test('quiet hours support midnight, exact end, daytime and invalid input', () => {
  const at = (hours, minutes) => new Date(2026,11,27,hours,minutes);
  assert.equal(isWithinQuietHours('22:30','07:30',at(22,30)),true);
  assert.equal(isWithinQuietHours('22:30','07:30',at(3,0)),true);
  assert.equal(isWithinQuietHours('22:30','07:30',at(7,30)),false);
  assert.equal(isWithinQuietHours('10:00','12:00',at(11,0)),true);
  assert.equal(isWithinQuietHours('25:00','12:00',at(11,0)),false);
});

test('the installed Android version determines update availability, including after installation',async()=>{
  let installed='2.1.1';
  const storage=new Map();
  globalThis.window={SfogliaNative:{getInstalledAppVersion:()=>JSON.stringify({versionName:installed})},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}};
  try {
    await withMockFetch([response(release(STABLE_FIXTURE))],async()=>{
      const check=await checkGitHubUpdate(repo);
      assert.equal(check.status, STABLE_FIXTURE === installed ? 'up-to-date' : 'update-available');
      assert.equal(check.currentVersion,installed);
      assert.equal(check.release.apkName,'FeedMiao-v'+STABLE_FIXTURE+'.apk');
    });
    installed=STABLE_FIXTURE;
    assert.equal(getCachedUpdateCheck(repo).status,'up-to-date');
  } finally {delete globalThis.window;}
});

test('native update bridge forwards progress and a signature rejection without reporting success',async()=>{
  const {downloadAndInstallNativeApk}=await import('../src/lib/appUpdater.ts');
  const expected=asset(STABLE_FIXTURE);
  const progress=[];
  globalThis.window={SfogliaNative:{downloadAndInstallApk(id,url,file){
    assert.equal(url,expected.browser_download_url);
    assert.equal(file,expected.name);
    window.__sfogliaUpdateProgress(id,50,100,200);
    window.__sfogliaUpdateCallback(id,JSON.stringify({ok:false,signatureMismatch:true}));
  }}};
  try{
    const result=await downloadAndInstallNativeApk(expected.browser_download_url,expected.name,value=>progress.push(value));
    assert.deepEqual(result,{ok:false,signatureMismatch:true});
    assert.deepEqual(progress,[{percent:50,downloadedBytes:100,totalBytes:200}]);
  } finally {delete globalThis.window;}
});

test('native updater, package metadata and Android identity agree',async()=>{
  const {readFile}=await import('node:fs/promises');
  const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
  const [android,pkg,lock,capacitor,config]=await Promise.all([
    read('android/app/build.gradle'),read('package.json'),read('package-lock.json'),
    read('capacitor.config.json'),read('android/app/src/main/res/xml/config.xml')
  ]);
  assert.equal(android.match(/versionName\s+"([^"]+)"/)[1],APP_VERSION);
  assert.equal(JSON.parse(pkg).version,APP_VERSION);
  assert.equal(JSON.parse(lock).version,APP_VERSION);
  assert.equal(JSON.parse(lock).packages[''].version,APP_VERSION);
  assert.equal(config.match(/<widget\b[^>]*\bversion="([^"]+)"/)[1],APP_VERSION);
  assert.equal(JSON.parse(capacitor).appId,'app.sfoglia.rss');
  assert.match(android,/applicationId "app\.sfoglia\.rss"/);
  assert.ok(Number(android.match(/versionCode\s+(\d+)/)[1])>=86);
});

test('Android widget resources no longer reference deleted legacy colors or drawables',async()=>{
  const {readdir,readFile}=await import('node:fs/promises');
  const root=new URL('../android/app/src/main/',import.meta.url);
  const legacyColor=/(?:@color\/|\bR\.color\.)(?:widget_card_\w+|widget_item_bg|widget_title_read)\b/;
  const legacyDrawable=/(?:@drawable\/|\bR\.drawable\.)(?:ic_widget_refresh|widget_card_[012]_bg|widget_item_bg|widget_refresh_btn_bg|widget_refresh_pill_bg)\b/;
  async function check(dir){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      const path=new URL(entry.name+(entry.isDirectory()?'/':''),dir);
      if(entry.isDirectory()) await check(path);
      else if(/\.(?:xml|java)$/.test(entry.name)){
        const content=await readFile(path,'utf8');
        assert.doesNotMatch(content,legacyColor,path.pathname);
        assert.doesNotMatch(content,legacyDrawable,path.pathname);
      }
    }
  }
  await check(root);
});

test('malformed updater results fail closed; permission and verified launch remain distinct',async()=>{
  const {downloadAndInstallNativeApk,installCachedNativeApk}=await import('../src/lib/appUpdater.ts');
  const expected=asset(STABLE_FIXTURE);
  let payload;const progress=[];
  globalThis.window={SfogliaNative:{
    downloadAndInstallApk(id){
      window.__sfogliaUpdateProgress(id,NaN,30,100);
      window.__sfogliaUpdateProgress(id,50,50,100);
      window.__sfogliaUpdateCallback(id,JSON.stringify(payload));
    },
    installCachedApk(){return JSON.stringify(payload);}
  }};
  try{
    for(payload of [null,[],{ok:'true',launched:true},{ok:true},{ok:true,launched:true,signatureMismatch:true},{ok:true,launched:true,needsPermission:true},{ok:true,launched:'true'}]){
      assert.equal((await downloadAndInstallNativeApk(expected.browser_download_url,expected.name)).ok,false);
      assert.equal(installCachedNativeApk(expected.name).ok,false);
    }
    payload={ok:true,needsPermission:true,launched:false,fileName:expected.name};
    assert.deepEqual(await downloadAndInstallNativeApk(expected.browser_download_url,expected.name,x=>progress.push(x)),payload);
    assert.deepEqual(progress,[{percent:50,downloadedBytes:50,totalBytes:100}]);
    payload={ok:true,launched:true,needsPermission:false};
    assert.deepEqual(installCachedNativeApk(expected.name),payload);
    payload={ok:false,signatureMismatch:true};
    assert.deepEqual(installCachedNativeApk(expected.name),payload);
  }finally{delete globalThis.window;}
  assert.equal((await downloadAndInstallNativeApk(expected.browser_download_url,expected.name)).ok,false);
});

test('specific signature warnings precede generic errors and deleted cached APK cannot be retried',async()=>{
  const {readFile}=await import('node:fs/promises');
  const source=await readFile(new URL('../src/components/AppUpdateView.tsx',import.meta.url),'utf8');
  for(const name of ['handleStartNativeInstall','handleInstallCached']){
    const block=source.slice(source.indexOf('const '+name));
    assert.ok(block.indexOf('if (res.signatureMismatch)')<block.indexOf('if (!res.ok)'));
  }
  assert.match(source,/if \(res.signatureMismatch\) \{\s*setPendingCachedApk\(null\)/);
});
