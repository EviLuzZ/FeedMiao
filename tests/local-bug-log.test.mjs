import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatLocalBugLog,normalizeNativeCrashEntries,safeLocalErrorLine} from '../src/lib/localBugLog.ts';
test('technical log retains safe error type and bundle position but rejects any raw sensitive payload',()=>{
 const at=new Date().toISOString();
 const log={id:'secret-id',timestamp:at,source:'runtime',message:'TypeError https://private.test/?token=secret user@example.com',details:'main-Ab123.js:42'};
 assert.match(safeLocalErrorLine(log),/TypeError · main-Ab123\.js:42/);
 const text=formatLocalBugLog([{at:Date.now(),kind:'java_exception',exception:'java.lang.IllegalStateException',frames:['app.sfoglia.rss.FeedMiaoServicesPlugin.listBooksFolder:99','user@example.com'],version:'3.0.8',status:0}], [log,{...log,details:'secret-file.epub:19',message:'raw private message'}],[],'3.0.8');
 assert.match(text,/java.lang.IllegalStateException/);
 assert.match(text,/FeedMiaoServicesPlugin.listBooksFolder:99/);
 assert.doesNotMatch(text,/private\.test|secret|user@example|raw private message/);
 assert.equal(normalizeNativeCrashEntries([{at:1,kind:'secret'}]).length,0);
});
test('local crash view uses no raw OS description or trace and remains separate from submission',()=>{
 const src=p=>readFileSync(p,'utf8');
 const java=src('android/app/src/main/java/app/sfoglia/rss/LocalCrashHistory.java');
 assert.match(java,/getHistoricalProcessExitReasons\(app.getPackageName\(\),0,15\)/);
 assert.doesNotMatch(java,/\.getDescription\(|\.getTraceInputStream\(|\.getMessage\(|\.getProcessName\(/);
 assert.match(java,/previous\.uncaughtException\(thread, error\)/);
 assert.match(src('src/components/BugReportView.tsx'),/<LocalBugLogPanel\/>/);
 assert.match(src('src/components/DiagnosticsView.tsx'),/<LocalBugLogPanel\/>/);
 assert.doesNotMatch(src('src/components/LocalBugLogPanel.tsx'),/sendContribution\(/);
});
test('library import sheet clearly distinguishes file picker, Drive provider and linked folder',()=>{
 const s=readFileSync('src/components/MiaoBooksLibrary.tsx','utf8');
 for(const label of ['Dal dispositivo','Google Drive','Collega una cartella','Scegli Drive nel selettore Android','Aggiorna','Scollega'])assert.ok(s.includes(label));
 assert.match(s,/accept="\.txt,text\/plain,\.pdf,application\/pdf,\.epub,application\/epub\+zip" multiple/);
});
