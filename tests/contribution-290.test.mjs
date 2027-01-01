import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readContribution,saveContribution,reportTechnicalError,DEFAULT_CONTRIBUTION} from '../src/lib/contributionPrefs.ts';
import {createServer} from 'vite';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('consent defaults OFF, manual changes persist, revoke disables native errors',async()=>{
  const storage=new Map(),history=[];
  globalThis.window={localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},dispatchEvent:()=>true,SfogliaNative:{},Capacitor:{getPlatform:()=> 'android',isPluginAvailable:()=>true,Plugins:{FeedMiaoServices:{setCrashConsent:async x=>{history.push(x)},recordTechnicalError:async x=>{history.push(x)}}}}};
  try{
    assert.deepEqual(readContribution(),DEFAULT_CONTRIBUTION);reportTechnicalError('runtime');assert.equal(history.length,0);
    assert.equal(await saveContribution({decided:true,crashes:true,weekly:false,wifiOnly:true}),true);
    reportTechnicalError('ui','Illegal invocation: https://private.example');reportTechnicalError('private url');assert.deepEqual(history,[{enabled:true},{category:'ui:illegal_invocation'}]);
    assert.equal(await saveContribution({decided:true,crashes:false,weekly:false,wifiOnly:true}),true);reportTechnicalError('ui');
    assert.deepEqual(history.at(-1),{enabled:false});assert.equal(readContribution().crashes,false);
    storage.set('feedmiao-contribution-v1','{"crashes":true,"weekly":true}');assert.deepEqual(readContribution(),DEFAULT_CONTRIBUTION);
  }finally{delete globalThis.window;}
});
test('cloud diagnostic summary exposes bounded counters only',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  try{
    const {technicalSummary}=await server.ssrLoadModule('/src/lib/contributionReports.ts');
    const config={androidApi:36,sources:{rss:3,telegram:2,youtube:1,amazon:1,secret:'https://private.example'},counters:{network:{native:{started:10,failed:1},http:{started:3,failed:2}}},memory:{appProcessPssBytes:500},cache:{temporaryLocalEstimateBytes:100},recordedErrorCount:2,rendering:{todayScroll:{slowFrames:3}},background:{failedChecks:0,lastBgDurationMs:2,durationMs:2},recentLocalErrors:['secret@example.com'],email:'secret@example.com'};
    const result=technicalSummary(config);assert.equal(result.requests,13);assert.equal(result.failures,3);assert.equal(result.rss,3);assert.doesNotMatch(JSON.stringify(result),/private|secret|https/);
  }finally{await server.close();}
});
test('native OAuth uses credential manager with original ID and isolated builds cannot send; crash collection defaults off',()=>{
  const plugin=read('android/app/src/main/java/app/sfoglia/rss/FeedMiaoServicesPlugin.java');
  assert.match(plugin,/GetSignInWithGoogleOption/);assert.match(plugin,/default_web_client_id/);assert.match(plugin,/app\.sfoglia\.rss/);assert.match(plugin,/consent\(\).*sendUnsentReports/);
  assert.doesNotMatch(plugin,/setCrashlyticsCollectionEnabled\(true\)|Log\.[a-z]+\(/);
  assert.match(read('android/app/src/main/AndroidManifest.xml'),/firebase_crashlytics_collection_enabled" android:value="false"/);
  const google=read('src/lib/googleSignIn.ts');assert.match(google,/signInWithCredential/);assert.match(google,/reauthenticateWithCredential/);assert.match(google,/signInWithPopup/);
  // Alpha intentionally does not use or require the production Android OAuth config.
  assert.doesNotMatch(read('android/app/build.gradle'),/apply plugin: 'com.google.gms.google-services'/);
  assert.match(read('src/hooks/useCloudSync.ts'),/if\(IS_ALPHA_PREVIEW\).*Accesso disattivato/);
});
test('reports use separate anonymous session and atomic server-side rate gates; no public reads',()=>{
  const rules=read('firestore.rules'),client=read('src/lib/contributionReports.ts');assert.match(rules,/firebase.sign_in_provider == 'anonymous'/);assert.match(rules,/allow get, list: if isAdmin\(\)/);assert.match(rules,/duration.value\(7, 'd'\)/);assert.match(rules,/duration.value\(60, 's'\)/);assert.match(client,/initializeApp\(firebaseConfig,APP\)/);assert.match(client,/runTransaction/);assert.match(client,/if\(!allowed\(\)\)/);assert.doesNotMatch(client,/setDoc\(/);
});

test('existing weekly consent requires reconfirmation for the expanded report, existing crash consent is preserved',async()=>{
  const storage=new Map([['feedmiao-contribution-v1',JSON.stringify({decided:true,crashes:true,weekly:true,wifiOnly:false})]]);
  globalThis.window={localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},dispatchEvent:()=>true};
  try{
    assert.deepEqual(readContribution(),{decided:false,crashes:true,weekly:false,wifiOnly:false});
    assert.equal(await saveContribution({decided:true,crashes:true,weekly:true,wifiOnly:false}),true);
    assert.deepEqual(readContribution(),{decided:true,crashes:true,weekly:true,wifiOnly:false});
    storage.set('feedmiao-contribution-v1',JSON.stringify({decided:true,crashes:false,weekly:false,wifiOnly:true}));
    assert.equal(readContribution().decided,true);
    assert.equal(readContribution().weekly,false);
  }finally{delete globalThis.window;}
});

test('native crash bridge failure does not erase explicitly enabled weekly consent',async()=>{
  const storage=new Map();
  globalThis.window={localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},dispatchEvent:()=>true,SfogliaNative:{},Capacitor:{getPlatform:()=> 'android',isPluginAvailable:()=>true,Plugins:{FeedMiaoServices:{setCrashConsent:async()=>{throw Error('native unavailable')}}}}};
  try{
    assert.equal(await saveContribution({decided:true,crashes:true,weekly:true,wifiOnly:true}),false);
    assert.deepEqual(readContribution(),{decided:true,crashes:false,weekly:true,wifiOnly:true});
  }finally{delete globalThis.window;}
});
test('setup separates diagnostics and preserves opt-in defaults',()=>{
 const wizard=read('src/components/LaunchExperience.tsx'), consent=read('src/components/ContributionConsent.tsx');
 assert.match(wizard,/step===5&&<ContributionConsent embedded onboarding/);
 assert.doesNotMatch(wizard,/Diagnostica facoltativa<\/summary>/);
 assert.match(consent,/Attiva diagnostica/);
 assert.match(consent,/No, grazie/);
 assert.equal(DEFAULT_CONTRIBUTION.crashes,false);
 assert.equal(DEFAULT_CONTRIBUTION.weekly,false);
});
