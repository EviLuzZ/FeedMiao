import { nativeServices } from './nativeServices.ts';
export type ContributionPrefs={ decided:boolean; crashes:boolean; weekly:boolean; wifiOnly:boolean };
const KEY='feedmiao-contribution-v1';
export const CONTRIBUTION_EVENT='feedmiao-contribution-changed';
export const DEFAULT_CONTRIBUTION:ContributionPrefs={decided:false,crashes:false,weekly:false,wifiOnly:true};
export function readContribution():ContributionPrefs {
  try {const d=JSON.parse(window.localStorage.getItem(KEY)||'null');
    if(d?.decided===true){
      const reconfirm=d.weekly===true&&d.diagnosticScope!==3;
      return {decided:!reconfirm,crashes:d.crashes===true,weekly:d.weekly===true&&!reconfirm,wifiOnly:d.wifiOnly!==false};
    }
  }catch{/* No access to storage = no consent. */}
  return {...DEFAULT_CONTRIBUTION};
}
export async function saveContribution(next:ContributionPrefs):Promise<boolean>{
  const prefs={diagnosticScope:3,decided:true,crashes:next.crashes===true,weekly:next.weekly===true,wifiOnly:next.wifiOnly!==false};
  const plugin=nativeServices();
  // Persist the disabled state first; failed native enable never opts in.
  try {
    if(!prefs.crashes) window.localStorage.setItem(KEY,JSON.stringify(prefs));
    if(plugin) await plugin.setCrashConsent({enabled:prefs.crashes});
    window.localStorage.setItem(KEY,JSON.stringify(prefs));
    window.dispatchEvent(new Event(CONTRIBUTION_EVENT));return true;
  }catch{
    try {window.localStorage.setItem(KEY,JSON.stringify({...prefs,crashes:false,weekly:false}));}catch{/* storage unavailable */}
    try {await plugin?.setCrashConsent({enabled:false});}catch{/* no automatic upload until reconciliation */}
    window.dispatchEvent(new Event(CONTRIBUTION_EVENT));return false;
  }
}
export function syncNativeConsent(){void nativeServices()?.setCrashConsent({enabled:readContribution().crashes}).catch(()=>{});}
export function reportTechnicalError(source:string,message=''){
  if(!readContribution().crashes||!['runtime','promise','ui'].includes(source))return;
  const known=[['illegal invocation','illegal_invocation'],['typeerror','type_error'],['referenceerror','reference_error'],['syntaxerror','syntax_error'],['rangeerror','range_error'],['timeout','timeout']];
  const kind=known.find(([needle])=>message.toLowerCase().includes(needle))?.[1]||'other';
  void nativeServices()?.recordTechnicalError({category:source+':'+kind}).catch(()=>{});
}
