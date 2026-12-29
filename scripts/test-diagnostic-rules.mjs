// Local-only regression check. Run from repository root with Firebase Auth and
// Firestore emulators on localhost:9099 and :8089, using demo-feedmiao-293 and
// the current firestore.rules. No production project or credentials are used.
import {initializeApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,signInAnonymously,signOut} from 'firebase/auth';
import {getFirestore,connectFirestoreEmulator,doc,collection,runTransaction,serverTimestamp,getDoc,terminate} from 'firebase/firestore';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const app=initializeApp({projectId:'demo-feedmiao-293',apiKey:'fake-api-key',authDomain:'demo-feedmiao-293.firebaseapp.com'});
const auth=getAuth(app),db=getFirestore(app);
connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
connectFirestoreEmulator(db,'127.0.0.1',8089);
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try{
 const {collectDiagnosticReport}=await server.ssrLoadModule('/src/lib/diagnostics.ts');
 const {fullDiagnosticMetrics,technicalSummary}=await server.ssrLoadModule('/src/lib/contributionReports.ts');
 const {recordCoverOutcome,recordDiagnosticError}=await server.ssrLoadModule('/src/lib/diagnosticCounters.ts');
 for(let i=0;i<32;i++)recordCoverOutcome('https://private-'+i+'.invalid/a','loaded');
 for(let i=0;i<50;i++)recordDiagnosticError('http','HTTP 503');
 const report=collectDiagnosticReport({version:'2.9.3',enabledSources:{rss:10,telegram:3,youtube:5,amazon:2},foregroundMinutes:15,backgroundEnabled:true,lastRssSync:null,cloudStatus:'signed_out',lastCloudSync:null,recordedErrors:0});
 await signInAnonymously(auth);
 async function send(metrics,kind='manualDiagnostic',description='',category=''){
  const uid=auth.currentUser.uid,ref=doc(collection(db,'feedbackReports')),gate=doc(db,'feedbackLimits',uid+'_'+kind);
  await runTransaction(db,async tx=>{await tx.get(gate);tx.set(gate,{reporterUid:uid,kind,lastReportId:ref.id,submittedAt:serverTimestamp()});tx.set(ref,{reportId:ref.id,reporterUid:uid,kind,appVersion:'2.9.3',platform:'web',category,description,metrics,submittedAt:serverTimestamp()})},{maxAttempts:1});
  return ref;
 }
 const full=fullDiagnosticMetrics(report);
 const ref=await send(full);
 console.log('PASS full diagnostic accepted',full.reportJson.length);
 await assert.rejects(getDoc(ref),{code:'permission-denied'});
 console.log('PASS private report cannot be read by submitter');
 await assert.rejects(send(full),{code:'permission-denied'});
 console.log('PASS manual rate limit enforced');
 await assert.rejects(send({schema:3,reportJson:full.reportJson.replace('"stable"','"private@example.com"')},'weekly'),{code:'permission-denied'});
 console.log('PASS arbitrary private text denied');
 await send(full,'weekly');console.log('PASS weekly diagnostic accepted');
 await assert.rejects(send(full,'weekly'),{code:'permission-denied'});
 console.log('PASS weekly rate limit enforced');
 await signOut(auth);await signInAnonymously(auth);
 await send(technicalSummary(report));console.log('PASS older summaries accepted');
 await send({},'manualBug','Synthetic test','Altro');console.log('PASS manual bug accepted');
}catch(e){console.error(e);process.exitCode=1;}
finally{await terminate(db);await server.close();process.exit(process.exitCode||0);}
