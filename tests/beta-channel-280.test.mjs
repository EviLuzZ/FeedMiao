import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {getUpdateChannel,saveUpdateChannel,compareReleaseVersions,isBetaVersion} from '../src/lib/updateChannel.ts';
import {checkGitHubUpdate,getCachedUpdateCheck,isChannelGitHubApkUrl,isStableGitHubApkUrl,downloadAndInstallNativeApk} from '../src/lib/appUpdater.ts';
import {FEEDBACK_EMAIL,buildFeedbackDraft,openFeedbackDraft,readTesterDeviceInfo} from '../src/lib/testerFeedback.ts';
const repo='EviLuzZ/FeedMiao';
const asset=(v,ext='apk')=>({name:'FeedMiao-v'+v+'.'+ext,browser_download_url:'https://github.com/'+repo+'/releases/download/v'+v+'/FeedMiao-v'+v+'.'+ext});
const release=(v,extra={})=>({tag_name:'v'+v,prerelease:isBetaVersion(v),assets:[asset(v)],...extra});
const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
async function withEnv(installed,run){
  const original=globalThis.fetch, storage=new Map(),requests=[];
  let queue=[];
  globalThis.window={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},SfogliaNative:{getInstalledAppVersion:()=>JSON.stringify({versionName:installed})}};
  globalThis.fetch=async url=>{requests.push(String(url));assert.ok(queue.length,'unexpected fetch');return queue.shift();};
  try {await run({set:(...responses)=>{queue=responses;},storage,requests});assert.equal(queue.length,0);}
  finally{delete globalThis.window;globalThis.fetch=original;}
}
test('channel defaults to Stable and preferences are local; beta.N ordering is numeric with final greater',()=>{
  assert.equal(getUpdateChannel(),'stable');
  assert.equal(compareReleaseVersions('2.9.0-beta.2','2.9.0-beta.10'),-1);
  assert.equal(compareReleaseVersions('2.9.0','2.9.0-beta.10'),1);
  assert.equal(compareReleaseVersions('2.8.9','2.9.0-beta.1'),-1);
  assert.equal(isBetaVersion('2.9.0-beta.0'),false);
});
test('legacy Beta preference cannot opt into prereleases; official updates only',async()=>{
  await withEnv('2.8.0',async ({set,requests,storage})=>{
    storage.set('feedmiao-update-channel-v1','beta');assert.equal(getUpdateChannel(),'stable');
    assert.equal(saveUpdateChannel('beta'),false);
    set(response(release('2.9.0-beta.1')),response([release('2.9.0-beta.1'),release('2.8.2')]));
    const current=await checkGitHubUpdate(repo);assert.equal(current.release.version,'2.8.2');assert.equal(current.channel,'stable');
    await assert.rejects(checkGitHubUpdate(repo,undefined,'beta'),/non è più disponibile/);
    assert.equal(getCachedUpdateCheck(repo).release.version,'2.8.2');
  });
});
test('legacy beta installations can upgrade to compatible stable',async()=>{
  await withEnv('2.9.0-beta.4',async ({set})=>{
    set(response(release('2.8.1')));assert.equal((await checkGitHubUpdate(repo)).status,'awaiting-stable');
    set(response(release('2.9.0')));assert.equal((await checkGitHubUpdate(repo)).status,'update-available');
  });
});
test('beta APK is rejected even with legacy channel value',async()=>{
  const beta=asset('2.9.0-beta.1');assert.equal(isStableGitHubApkUrl(beta.browser_download_url),false);assert.equal(isChannelGitHubApkUrl(beta.browser_download_url,'beta'),false);
  await withEnv('2.8.0',async()=>{let called=0;window.SfogliaNative.downloadAndInstallApk=()=>{called++;};assert.equal((await downloadAndInstallNativeApk(beta.browser_download_url,beta.name)).ok,false);assert.equal(called,0);});
});
test('email draft only opens on request, recipient fixed, metadata allowlisted, report forwarded exactly',async()=>{
  await withEnv('2.8.0',async()=>{
    let calls=[];
    window.SfogliaNative.getTesterDeviceInfo=()=>JSON.stringify({manufacturer:'Samsung',model:'SM-S928B',androidVersion:'16',serial:'secret',account:'private@example.com'});
    window.SfogliaNative.composeDiagnosticEmail=(...args)=>{calls.push(args);return true;};
    assert.deepEqual(readTesterDeviceInfo(),{manufacturer:'Samsung',model:'SM-S928B',androidVersion:'16'});
    const draft=buildFeedbackDraft('Segnalazione bug','La lista non scorre');
    assert.equal(draft.recipient,FEEDBACK_EMAIL);assert.equal(draft.recipient,'feedmiao@gmail.com');assert.match(draft.body,/La lista non scorre/);
    assert.equal(calls.length,0);
    const json=JSON.stringify({schema:3,counters:{},appVersion:'2.8.0'});
    assert.equal(openFeedbackDraft(draft,'feedmiao-diagnostica-2026-12-29.json',json),'native');
    assert.deepEqual(calls[0],['feedmiao-diagnostica-2026-12-29.json',json,draft.recipient,draft.subject,draft.body]);
  });
});
test('workflow keeps beta prerelease separate and verifies version codes and original signature gates',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/build-apk.yml',import.meta.url),'utf8');
  assert.match(workflow,/FLAGS=\(--prerelease --latest=false\)/);
  assert.match(workflow,/refs\/heads\/beta\/\*/);
  assert.match(workflow,/NEW_CODE > OLD_CODE/);
  assert.match(workflow,/VerifyApkUpgrade\.java/);
  assert.match(workflow,/release già esistente/i);
  const native=readFileSync(new URL('../android/app/src/main/java/app/sfoglia/rss/MainActivity.java',import.meta.url),'utf8');
  assert.match(native,/archiveVersion <= installedVersion/);
  assert.match(native,/Intent\.EXTRA_EMAIL/);
  assert.match(native,/composeDiagnosticEmail/);
  assert.doesNotMatch(native.slice(native.indexOf('public String getTesterDeviceInfo()'),native.indexOf('public boolean composeDiagnosticEmail')),/SERIAL|ANDROID_ID|account/);
});
