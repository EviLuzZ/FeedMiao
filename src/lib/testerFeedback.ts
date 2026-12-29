import {getUpdateChannel} from './updateChannel.ts';
import {getEffectiveInstalledVersion} from './appUpdater.ts';

export const FEEDBACK_EMAIL='feedmiao@gmail.com';
export const FEEDBACK_KINDS=['Diagnostica','Segnalazione bug','Suggerimento'] as const;
export type FeedbackKind=typeof FEEDBACK_KINDS[number];
type NativeFeedbackBridge={
  getTesterDeviceInfo?:()=>string;
  composeDiagnosticEmail?:(filename:string,content:string,recipient:string,subject:string,body:string)=>boolean;
};
function nativeFeedback():NativeFeedbackBridge|undefined {
  return typeof window==='undefined'?undefined:(window as unknown as {SfogliaNative?:NativeFeedbackBridge}).SfogliaNative;
}
function safeDeviceText(value:unknown):string|null {
  return typeof value==='string' && /^[\p{L}\p{N} ._()\-+]{1,100}$/u.test(value.trim()) ? value.trim() : null;
}
/** Called on explicit preview only; no serial, account, Android ID, location or raw user agent. */
export function readTesterDeviceInfo() {
  try {
    const raw=nativeFeedback()?.getTesterDeviceInfo?.();
    if(raw){const data=JSON.parse(raw);
      return {manufacturer:safeDeviceText(data.manufacturer),model:safeDeviceText(data.model),androidVersion:safeDeviceText(data.androidVersion)};
    }
  } catch {/* Optional metadata; older builds work without it. */}
  return null;
}
export function buildFeedbackDraft(kind:FeedbackKind,description:string,version=getEffectiveInstalledVersion()) {
  const title=FEEDBACK_KINDS.includes(kind)?kind:'Diagnostica';
  return {recipient:FEEDBACK_EMAIL,subject:'FeedMiao · '+title+' · v'+version,
    body:[title,'Versione: '+version,'Canale: '+(getUpdateChannel()==='beta'?'Beta':'Stabile'),'',description.trim().slice(0,2000)||'Nessuna descrizione aggiunta.','','Se disponibile, il report tecnico è allegato.'].join('\n')};
}
export function diagnosticFilename(capturedAt:number):string {
  return 'feedmiao-diagnostica-'+new Date(capturedAt).toISOString().slice(0,10)+'.json';
}
/** Starts a user-editable draft; never sends a message or sends data to a backend. */
export function openFeedbackDraft(draft:ReturnType<typeof buildFeedbackDraft>,filename:string,content:string):'native'|'manual'|'unavailable' {
  try {
    const bridge=nativeFeedback();
    if(bridge?.composeDiagnosticEmail)return bridge.composeDiagnosticEmail(filename,content,draft.recipient,draft.subject,draft.body)===true?'native':'unavailable';
    if(typeof window==='undefined')return 'unavailable';
    // Browsers cannot attach files via mailto; the user downloads the report separately.
    window.location.href='mailto:'+draft.recipient+'?subject='+encodeURIComponent(draft.subject)+'&body='+encodeURIComponent(draft.body);
    return 'manual';
  }catch{return 'unavailable';}
}

/** A regular bug report carries only the user description and basic, editable metadata. */
export function buildBugReportDraft(category:string,description:string,version=getEffectiveInstalledVersion()) {
  const device=readTesterDeviceInfo();
  const draft=buildFeedbackDraft('Segnalazione bug',description,version);
  draft.body=[
    'Segnalazione bug',
    'Versione: '+version,
    'Canale: '+(getUpdateChannel()==='beta'?'Beta':'Stabile'),
    'Categoria: '+category,
    ...(device?.model?['Dispositivo: '+[device.manufacturer,device.model].filter(Boolean).join(' ')]:[]),
    ...(device?.androidVersion?['Android: '+device.androidVersion]:[]),
    '',
    'Descrizione:',
    description.trim().slice(0,1500),
  ].join('\n');
  return draft;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
