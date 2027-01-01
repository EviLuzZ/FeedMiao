import { getApps, initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { collection, doc, getFirestore, runTransaction, serverTimestamp } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { APP_VERSION, IS_ISOLATED_BETA, IS_MIGRATION_PREVIEW } from './appInfo';
import { readContribution } from './contributionPrefs';
import type { DiagnosticReport } from './diagnostics';
import { isNativeAndroid } from './nativeServices';
import {prepareAppCheck} from './firebaseAppCheck';
export type ReportKind='manualBug'|'manualDiagnostic'|'weekly';
const APP='feedmiao-contributions';
let authPromise:ReturnType<typeof signInAnonymously>|null=null;
function services(){
  const app=getApps().find(a=>a.name===APP)||initializeApp(firebaseConfig,APP);
  prepareAppCheck(app);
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
/** Same allowlisted diagnostic snapshot as the local JSON export. Stored as JSON
 * to preserve all nested counters and ordered error samples without arbitrary
 * unvalidated Firestore map keys. */
export function fullDiagnosticMetrics(r:DiagnosticReport){
  const reportJson=JSON.stringify(r);
  if(reportJson.length>24000||!DIAGNOSTIC_JSON_PATTERN.test(reportJson))throw new Error('Dati diagnostici non validi.');
  return {schema:3,reportJson};
}
export const DIAGNOSTIC_JSON_PATTERN = new RegExp(String.raw`^\{"schema":3,([0-9eE+.,:{}\[\] -]|true|false|null|"(offlineArchiveEstimateBytes|temporaryLocalEstimateBytes|nativeHeapAllocatedBytes|unmeasuredNativeWebCache|firstContentfulPaintMs|skipped_battery_saver|skipped_notifications|telegramEstimateBytes|notificationsAllowed|youtubeEstimateBytes|forcedCacheBypasses|recentRequestErrors|appProcessPssBytes|foreground_resumed|recordedErrorCount|savedEstimateBytes|backgroundEnabled|conditionalReuses|foregroundMinutes|javaHeapUsedBytes|miscEstimateBytes|price_unavailable|recentLocalErrors|metadataCacheHit|sessionStartedAt|successfulChecks|unverified_email|jsHeapUsedBytes|metadataRequest|skipped_network|source_cooldown|estimatedBytes|memoryEstimate|metadataShared|offlineSkipped|web-or-desktop|budgetSkipped|imageCooldown|imageFailures|lastSuccessAt|process_ended|sampledFrames|scheduledWork|updateChannel|backoffSkips|failedChecks|invalid_feed|interrupted|lastRssSync|meanFrameMs|sharedJoins|todayScroll|unavailable|androidApi|appVersion|background|capturedAt|connecting|connection|durationMs|httpStatus|lastSyncAt|powerSaver|restricted|signed_out|slowFrames|available|cancelled|lastRunAt|reconnect|recovered|rendering|scheduled|transport|articles|category|cellular|counters|ethernet|overflow|platform|telegram|android|backoff|blocked|entries|metered|missing|network|no_work|offline|partial|promise|refresh|running|runtime|samples|sources|started|syncing|timeout|totalMs|unknown|youtube|active|amazon|covers|digest|failed|images|loaded|lookup|memory|misses|native|online|reason|schema|source|stable|status|synced|totals|cache|cloud|count|drive|error|feeds|never|other|beta|hits|http|kind|last|mean|news|peak|slot|wifi|max|min|rss|at|ok|ui|[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}(-beta\.[0-9]{1,6})?|android_stop(_[0-9]{1,3})?)")+\}$`);
export async function sendContribution(kind:ReportKind, payload:{category?:string;description?:string;report?:DiagnosticReport}):Promise<string>{
  if(IS_ISOLATED_BETA||IS_MIGRATION_PREVIEW)throw new Error('Invio non disponibile nella copia di migrazione.');
  const allowed=()=>kind!=='weekly'||readContribution().weekly;
  if(!allowed()||typeof navigator==='undefined'||navigator.onLine===false)throw new Error('Invio non disponibile.');
  if(kind!=='manualBug'&&!payload.report)throw new Error('Report diagnostico mancante.');
  const metrics=kind!=='manualBug'&&payload.report?fullDiagnosticMetrics(payload.report):{};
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
    metrics,submittedAt:serverTimestamp()};
  await runTransaction(db,async tx=>{
    await tx.get(gate); // server-backed; no offline write queue
    if(!allowed())throw new Error('Consenso revocato.');
    tx.set(gate,{reporterUid:user.uid,kind,lastReportId:report.id,submittedAt:serverTimestamp()});
    tx.set(report,data);
  },{maxAttempts:2});
  return report.id;
}
