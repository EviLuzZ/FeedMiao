import test from 'node:test';
import assert from 'node:assert/strict';
import {beginMeasuredRefresh,getDiagnosticCounters,measureNativeRequest,diagnosticFetch} from '../src/lib/diagnosticCounters.ts';
import {SharedRequests} from '../src/lib/resourceBudget.ts';
import {searchSettingsCatalog} from '../src/lib/settingsPrefs.ts';
import {createServer} from 'vite';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFile} from 'node:fs/promises';

test('request counters count executed requests, HTTP failures, cancellations, and shared joins without storing URLs',async()=>{
  const before=getDiagnosticCounters();
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async input=>{
      if(String(input).includes('abort'))throw new DOMException('private payload','AbortError');
      return new Response('private response',{status:String(input).includes('error')?503:200});
    };
    await diagnosticFetch('https://private.example/secret');
    await diagnosticFetch('https://private.example/error');
    await assert.rejects(diagnosticFetch('https://private.example/abort'),{name:'AbortError'});
    const pool=new SharedRequests(3,false,true);
    const task=()=>measureNativeRequest(async()=>42);
    assert.deepEqual(await Promise.all([pool.run('secret-url',task),pool.run('secret-url',task),pool.run('secret-url',task)]),[42,42,42]);
    await assert.rejects(measureNativeRequest(async()=>{throw new Error('private-error');}));
    const after=getDiagnosticCounters();
    assert.equal(after.network.http.started-before.network.http.started,3);
    assert.equal(after.network.http.ok-before.network.http.ok,1);
    assert.equal(after.network.http.failed-before.network.http.failed,1);
    assert.equal(after.network.http.cancelled-before.network.http.cancelled,1);
    assert.equal(after.network.native.started-before.network.native.started,2);
    assert.equal(after.network.native.failed-before.network.native.failed,1);
    assert.equal(after.network.native.active,0);
    assert.equal(after.sharedJoins-before.sharedJoins,2);
    assert.doesNotMatch(JSON.stringify(after),/private|secret|https/);
  }finally{globalThis.fetch=original;}
});
test('refresh measurement tracks the latest attempt, overlapping requests, partial failure and cancellation',()=>{
  const old=beginMeasuredRefresh('rss'),latest=beginMeasuredRefresh('rss');
  assert.equal(getDiagnosticCounters().refresh.rss.active,2);
  latest(2,1);old(7,0);old(8,0);
  const state=getDiagnosticCounters().refresh.rss;
  assert.equal(state.active,0);
  assert.equal(state.last.ok,2);
  assert.equal(state.last.failed,1);
  assert.equal(state.last.cancelled,false);
  assert.ok(state.last.durationMs>=0);
  beginMeasuredRefresh('youtube')(0,2,true);
  assert.equal(getDiagnosticCounters().refresh.youtube.last.cancelled,true);
});
test('diagnostic report is searchable, reads native estimates on demand, and only exports whitelisted fields',async()=>{
  assert.ok(searchSettingsCatalog('diagnostica').some(item=>item.target==='diagnostics'));
  assert.equal(searchSettingsCatalog('diagnostica','beta')[0].target,'diagnostics');
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  const captured=[];
  const storage=new Map([['feedmiao_telegram_posts_v1','private source title'],['sfoglia_error_logs_v1','private error text'],['feedmiao_article_archive_v1','secret article link']]);
  globalThis.window={localStorage:{getItem:key=>storage.get(key)??null},SfogliaNative:{
    getPowerDiagnostics:()=>JSON.stringify({androidSdkInt:35,deviceLabel:'Unique device model',scheduleSignature:'private-config',jobScheduled:true,lastBgRunMs:1700000000000,lastBgSuccessMs:1700000000000,lastBgStatus:'partial',lastBgDurationMs:2345,lastBgSuccessCount:2,lastBgFailureCount:1,networkTransport:'wifi',notificationsAllowed:true}),
    getAppMemoryDiagnostics:()=>JSON.stringify({appProcessPssBytes:123456,javaHeapUsedBytes:12345,secret:'private token'}),
    shareBackupFile:(filename,text)=>{captured.push({filename,text});return true;}
  }};
  try{
    const {collectDiagnosticReport,exportDiagnosticReport}=await server.ssrLoadModule('/src/lib/diagnostics.ts');
    const {DiagnosticsView}=await server.ssrLoadModule('/src/components/DiagnosticsView.tsx');
    const {fullDiagnosticMetrics,DIAGNOSTIC_JSON_PATTERN}=await server.ssrLoadModule('/src/lib/contributionReports.ts');
    const {recordCoverOutcome,recordDiagnosticError}=await server.ssrLoadModule('/src/lib/diagnosticCounters.ts');
    for(let i=0;i<32;i++)recordCoverOutcome('https://private-'+i+'.example/image','loaded');
    for(let i=0;i<50;i++)recordDiagnosticError('http','HTTP 503 https://private.example');
    const context={version:'2.1.1',enabledSources:{rss:3,telegram:2,youtube:1,amazon:1},foregroundMinutes:5,backgroundEnabled:true,lastRssSync:'2026-12-27T10:00:00Z',cloudStatus:'synced',lastCloudSync:'2026-12-27T10:15:00Z',recordedErrors:1,email:'private@example.com'};
    const report=collectDiagnosticReport(context);
    assert.equal(report.background.status,'partial');
    assert.equal(report.background.successfulChecks,2);
    assert.equal(report.memory.appProcessPssBytes,123456);
    assert.ok(report.cache.temporaryLocalEstimateBytes>0);
    assert.equal(exportDiagnosticReport(report),true);
    assert.match(captured[0].filename,/^feedmiao-diagnostica-.*\.json$/);
    assert.deepEqual(JSON.parse(captured[0].text),report);
    const metrics=fullDiagnosticMetrics(report);
    assert.deepEqual(JSON.parse(metrics.reportJson),report);
    assert.equal(metrics.schema,3);
    assert.ok(DIAGNOSTIC_JSON_PATTERN.test(metrics.reportJson));
    assert.throws(()=>fullDiagnosticMetrics({...report,private:'https://private.example'}),/non validi/);
    const rules=await readFile(new URL('../firestore.rules',import.meta.url),'utf8');
    const rulePattern=rules.match(/m\.reportJson\.matches\('([^']+)'\)/)[1].replace(/\\\\/g,'\\');
    assert.equal(rulePattern,DIAGNOSTIC_JSON_PATTERN.source);
    assert.doesNotMatch(captured[0].text,/private|secret|Unique device model|@example|scheduleSignature/);
    const markup=renderToStaticMarkup(React.createElement(DiagnosticsView,{context,onBack:()=>{}}));
    assert.match(markup,/Diagnostica/);assert.match(markup,/Invia diagnostica periodica/);assert.doesNotMatch(markup,/Esporta report diagnostico|Esamina e invia report|RAM processo Android|Parziale/);
    delete globalThis.window;
    const fallback=collectDiagnosticReport({...context,lastCloudSync:null});
    assert.equal(fallback.background.available,false);
    assert.equal(fallback.memory.appProcessPssBytes,null);
    assert.equal(fallback.cloud.lastSyncAt,null);
  }finally{delete globalThis.window;await server.close();}
});
test('native job records real successful checks and reports interrupted and partial cycles',async()=>{
  const native=await readFile(new URL('../android/app/src/main/java/app/sfoglia/rss/BackgroundCheckJobService.java',import.meta.url),'utf8');
  assert.match(native,/if \(successfulChecks > 0\) editor.putLong\(KEY_LAST_BG_SUCCESS_MS/);
  assert.match(native,/failedChecks > 0 \? \(successfulChecks > 0 \? "partial" : "error"\)/);
  assert.match(native,/sForegroundActive \? "interrupted"/);
  assert.match(native,/if \(checkAmazon && !cancelled.get\(\) && !sForegroundActive\)/);
  assert.match(native,/sJobRunning.compareAndSet\(false, true\)[\s\S]*?mCancelled.set\(false\)/);
});
