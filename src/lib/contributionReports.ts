import { getApps, initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { collection, doc, getFirestore, runTransaction, serverTimestamp } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { APP_VERSION, IS_MIGRATION_PREVIEW } from './appInfo';
import { readContribution } from './contributionPrefs';
import type { DiagnosticReport } from './diagnostics';
import { isNativeAndroid } from './nativeServices';
export type ReportKind='manualBug'|'manualDiagnostic'|'weekly';
const APP='feedmiao-contributions';
let authPromise:ReturnType<typeof signInAnonymously>|null=null;
function services(){
  const app=getApps().find(a=>a.name===APP)||initializeApp(firebaseConfig,APP);
  return {auth:getAuth(app),db:getFirestore(app,firebaseConfig.firestoreDatabaseId)};
}
const safeNum=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)?Math.max(0,Math.min(1e12,Math.round(x))):null;
/** Deliberately allowlist aggregate metrics. Never include raw logs, URLs, source names, account, titles or device identifiers. */
export function technicalSummary(r:DiagnosticReport){return {
  schema:1, androidApi:safeNum(r.androidApi),
  rss:safeNum(r.sources.rss), telegram:safeNum(r.sources.telegram), youtube:safeNum(r.sources.youtube), amazon:safeNum(r.sources.amazon),
  requests:safeNum(r.counters.network.native.started+r.counters.network.http.started), failures:safeNum(r.counters.network.native.failed+r.counters.network.http.failed),
  memoryPss:safeNum(r.memory.appProcessPssBytes), cacheBytes:safeNum(r.cache.temporaryLocalEstimateBytes),
  errors:safeNum(r.recordedErrorCount), slowFrames:safeNum(r.rendering.todayScroll.slowFrames),
  backgroundErrors:safeNum(r.background.failedChecks), backgroundDuration:safeNum(r.background.durationMs),
};}
export async function sendContribution(kind:ReportKind, payload:{category?:string;description?:string;report?:DiagnosticReport}):Promise<string>{
  if(IS_MIGRATION_PREVIEW)throw new Error('Invio non disponibile nella copia di migrazione.');
  const allowed=()=>kind!=='weekly'||readContribution().weekly;
  if(!allowed()||typeof navigator==='undefined'||navigator.onLine===false)throw new Error('Invio non disponibile.');
  const {auth,db}=services();
  await auth.authStateReady();
  if(!allowed())throw new Error('Consenso revocato.');
  if(!auth.currentUser){authPromise??=signInAnonymously(auth).finally(()=>{authPromise=null;});await authPromise;}
  const user=auth.currentUser;
  if(!user?.isAnonymous||!allowed())throw new Error('Invio non disponibile.');
  const report=doc(collection(db,'feedbackReports'));
  const gate=doc(db,'feedbackLimits',`${user.uid}_${kind}`);
  const data={reportId:report.id,reporterUid:user.uid,kind,appVersion:APP_VERSION,platform:isNativeAndroid()?'android':'web',
    category:kind==='manualBug'?(payload.category||'Altro'):'',description:kind==='manualBug'?(payload.description||'').trim().slice(0,1500):'',
    metrics:payload.report?technicalSummary(payload.report):{},submittedAt:serverTimestamp()};
  await runTransaction(db,async tx=>{
    await tx.get(gate); // server-backed; no offline write queue
    if(!allowed())throw new Error('Consenso revocato.');
    tx.set(gate,{reporterUid:user.uid,kind,lastReportId:report.id,submittedAt:serverTimestamp()});
    tx.set(report,data);
  },{maxAttempts:2});
  return report.id;
}
