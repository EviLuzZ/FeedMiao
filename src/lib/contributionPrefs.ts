import { nativeServices } from './nativeServices.ts';
export type ContributionPrefs={ decided:boolean; crashes:boolean; weekly:boolean; wifiOnly:boolean };
const PREMIUM_BETA=import.meta.env?.VITE_FEEDMIAO_PREMIUM_BETA==='true';
export function canReportCrashes(){return !PREMIUM_BETA&&!!nativeServices();}
const crashService=()=>PREMIUM_BETA?undefined:nativeServices();
const KEY='feedmiao-contribution-v1';
export const CONTRIBUTION_EVENT='feedmiao-contribution-changed';
export const DEFAULT_CONTRIBUTION:ContributionPrefs={decided:false,crashes:false,weekly:false,wifiOnly:true};
export function readContribution():ContributionPrefs {
  try {const d=JSON.parse(window.localStorage.getItem(KEY)||'null');
    if(d?.decided===true){
      const reconfirm=d.weekly===true&&d.diagnosticScope!==3;
      return {decided:!reconfirm,crashes:!PREMIUM_BETA&&d.crashes===true,weekly:d.weekly===true&&!reconfirm,wifiOnly:d.wifiOnly!==false};
    }
  }catch{/* No access to storage = no consent. */}
  return {...DEFAULT_CONTRIBUTION};
}
export async function saveContribution(next:ContributionPrefs):Promise<boolean>{
  const prefs={diagnosticScope:3,decided:true,crashes:!PREMIUM_BETA&&next.crashes===true,weekly:next.weekly===true,wifiOnly:next.wifiOnly!==false};
  const plugin=crashService();
  const notify=()=>window.dispatchEvent(new Event(CONTRIBUTION_EVENT));
  let nativeOk=!(PREMIUM_BETA&&next.crashes===true);
  // Persist revocation before contacting the native bridge.
  try {
    if(!prefs.crashes) window.localStorage.setItem(KEY,JSON.stringify(prefs));
    if(plugin){
      try {await plugin.setCrashConsent({enabled:prefs.crashes});}
      catch {
        nativeOk=false;
        try {await plugin.setCrashConsent({enabled:false});}catch{/* native unavailable */}
      }
    }
    // A native Crashlytics failure must not discard an independently granted weekly report.
    window.localStorage.setItem(KEY,JSON.stringify({...prefs,crashes:nativeOk&&prefs.crashes}));
    notify();
    return nativeOk;
  }catch{
    try {window.localStorage.setItem(KEY,JSON.stringify({...prefs,crashes:false,weekly:false}));}catch{/* storage unavailable */}
    try {await plugin?.setCrashConsent({enabled:false});}catch{/* no automatic upload until reconciliation */}
    notify();return false;
  }
}
export function syncNativeConsent(){void crashService()?.setCrashConsent({enabled:readContribution().crashes}).catch(()=>{});}
export function reportTechnicalError(source:string,message=''){
  if(!readContribution().crashes||!['runtime','promise','ui'].includes(source))return;
  const known=[['illegal invocation','illegal_invocation'],['typeerror','type_error'],['referenceerror','reference_error'],['syntaxerror','syntax_error'],['rangeerror','range_error'],['timeout','timeout']];
  const kind=known.find(([needle])=>message.toLowerCase().includes(needle))?.[1]||'other';
  void crashService()?.recordTechnicalError({category:source+':'+kind}).catch(()=>{});
}
