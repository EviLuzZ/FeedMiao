import {getBookImportDiagnostics} from './miaoBookImport';
import {getUpdateChannel} from './updateChannel';
import {diagnosticFilename} from './testerFeedback';
import {getDiagnosticCounters,getRecentDiagnosticErrors,getScrollMetrics,classifyDiagnosticError,type RefreshPlatform} from './diagnosticCounters';
import {getTemporaryNetworkCacheMetrics,shareNativeBackupFile} from './clientRss';
import {readErrorLogs} from './errorLogger';
import {getCacheUsageSummary,readPowerDiagnostics} from './performancePrefs';

/** Only fields deliberately selected for a privacy-preserving report are exported. */
export interface DiagnosticContext {
  version:string;
  enabledSources:Record<RefreshPlatform,number>;
  foregroundMinutes:number;
  backgroundEnabled:boolean;
  lastRssSync:string|null;
  cloudStatus:'signed_out'|'unverified_email'|'connecting'|'syncing'|'synced'|'error'|'unavailable';
  lastCloudSync:string|null;
  recordedErrors:number;
}
function bytes(value:unknown):number|null{
  return typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.round(value):null;
}
const memorySamples:Record<string,{count:number;min:number;max:number;mean:number}>={};
function sampleMemory(key:string,value:number|null){
  if(value===null)return;
  const old=memorySamples[key];
  memorySamples[key]=old?{count:old.count+1,min:Math.min(old.min,value),max:Math.max(old.max,value),mean:old.mean+(value-old.mean)/(old.count+1)}:{count:1,min:value,max:value,mean:value};
}
function readMemory(){
  let appProcessPssBytes:number|null=null,javaHeapUsedBytes:number|null=null,jsHeapUsedBytes:number|null=null,nativeHeapAllocatedBytes:number|null=null;
  try{
    if(typeof window!=='undefined'){
      const bridge=(window as unknown as {SfogliaNative?:{getAppMemoryDiagnostics?:()=>string}}).SfogliaNative;
      if(typeof bridge?.getAppMemoryDiagnostics==='function'){
        const data=JSON.parse(bridge.getAppMemoryDiagnostics());
        appProcessPssBytes=bytes(data.appProcessPssBytes);
        javaHeapUsedBytes=bytes(data.javaHeapUsedBytes);
        nativeHeapAllocatedBytes=bytes(data.nativeHeapAllocatedBytes);
      }
    }
  }catch{/* Older Android builds may not expose memory diagnostics. */}
  try{
    if(typeof performance!=='undefined')jsHeapUsedBytes=bytes((performance as Performance&{memory?:{usedJSHeapSize?:number}}).memory?.usedJSHeapSize);
  }catch{/* Not standardized in all WebViews. */}
  for(const [key,value] of Object.entries({appProcessPssBytes,javaHeapUsedBytes,jsHeapUsedBytes,nativeHeapAllocatedBytes}))sampleMemory(key,value);
  return {appProcessPssBytes,javaHeapUsedBytes,jsHeapUsedBytes,nativeHeapAllocatedBytes,samples:Object.fromEntries(Object.entries(memorySamples).map(([key,value])=>[key,{...value,mean:Math.round(value.mean)}]))};
}
function timestamp(value:string|number|null|undefined):number|null {
  if(!value)return null;
  const n=typeof value==='number'?value:Date.parse(value);
  return Number.isFinite(n)&&n>0?n:null;
}
export function collectDiagnosticReport(context:DiagnosticContext){
  const power=readPowerDiagnostics();
  const storage=getCacheUsageSummary();
  return {
    schema:3,updateChannel:getUpdateChannel(),appVersion:context.version,capturedAt:Date.now(),
    platform:power.isAndroidNative?'android':'web-or-desktop',androidApi:power.androidSdkInt,
    sources:{rss:context.enabledSources.rss,telegram:context.enabledSources.telegram,youtube:context.enabledSources.youtube,amazon:context.enabledSources.amazon},
    counters:getDiagnosticCounters(),
    miaoBooksImport:getBookImportDiagnostics(),
    memory:readMemory(),
    rendering:{todayScroll:getScrollMetrics(),firstContentfulPaintMs:typeof performance!=='undefined'&&typeof performance.getEntriesByName==='function'?bytes(performance.getEntriesByName('first-contentful-paint')[0]?.startTime):null},
    cache:{temporaryLocalEstimateBytes:storage.totalBytes,telegramEstimateBytes:storage.telegramPostsBytes,youtubeEstimateBytes:storage.youtubeVideosBytes,miscEstimateBytes:storage.miscCacheBytes,offlineArchiveEstimateBytes:storage.preservedOfflineArchiveBytes,savedEstimateBytes:storage.preservedSavedBytes,unmeasuredNativeWebCache:storage.hasNativeWebCache,memoryEstimate:getTemporaryNetworkCacheMetrics()},
    refresh:{foregroundMinutes:context.foregroundMinutes,lastRssSync:timestamp(context.lastRssSync),backgroundEnabled:context.backgroundEnabled},
    background:{available:power.isAndroidNative,scheduled:power.jobScheduled,status:power.lastBgStatus,reason:power.lastBgReason??null,
      lastRunAt:timestamp(power.lastBgRunMs),lastSuccessAt:timestamp(power.lastBgSuccessMs),
      durationMs:bytes(power.lastBgDurationMs),successfulChecks:bytes(power.lastBgSuccessCount),failedChecks:bytes(power.lastBgFailureCount),
      restricted:power.backgroundRestricted,powerSaver:power.powerSaveMode,notificationsAllowed:power.notificationsAllowed},
    connection:{online:power.network.online,transport:power.network.transport,metered:power.network.isMetered},
    cloud:{status:context.cloudStatus,lastSyncAt:timestamp(context.lastCloudSync)},
    recordedErrorCount:context.recordedErrors,
    recentRequestErrors:getRecentDiagnosticErrors(),
    recentLocalErrors:readErrorLogs().slice(0,50).map(e=>({source:e.source,...classifyDiagnosticError(e.message)})),
  };
}
export type DiagnosticReport=ReturnType<typeof collectDiagnosticReport>;
export function exportDiagnosticReport(report:DiagnosticReport):boolean{
  const filename=diagnosticFilename(report.capturedAt);
  const content=JSON.stringify(report,null,2);
  if(shareNativeBackupFile(filename,content))return true;
  if(typeof document==='undefined')return false;
  try{
    const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=filename;
    document.body.appendChild(a);a.click();a.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),2000);
    return true;
  }catch{return false;}
}
