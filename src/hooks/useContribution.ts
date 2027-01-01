import {useEffect,useRef,useState} from 'react';
import {readContribution,CONTRIBUTION_EVENT,syncNativeConsent} from '../lib/contributionPrefs';
import {collectDiagnosticReport,type DiagnosticContext} from '../lib/diagnostics';
import {sendContribution} from '../lib/contributionReports';
import {IS_ISOLATED_BETA,IS_MIGRATION_PREVIEW} from '../lib/appInfo';
import {readPowerDiagnostics} from '../lib/performancePrefs';
const WEEK=7*24*60*60*1000;
const KEY='feedmiao-last-weekly-report-v1';
export function useContribution(context:DiagnosticContext,canPrompt:boolean){
  const ref=useRef(context);ref.current=context;
  const [show,setShow]=useState(false);
  useEffect(()=>{
    if(IS_ISOLATED_BETA||IS_MIGRATION_PREVIEW||!canPrompt||readContribution().decided)return;
    const timer=window.setTimeout(()=>{if(document.visibilityState==='visible'&&!readContribution().decided)setShow(true);},1200);
    return()=>window.clearTimeout(timer);
  },[canPrompt]);
  useEffect(()=>{
    if(IS_ISOLATED_BETA||IS_MIGRATION_PREVIEW)return;
    syncNativeConsent();
    let busy=false;let lastAttempt=0;
    const tick=async()=>{
      const p=readContribution();if(!p.weekly||busy||document.visibilityState!=='visible'||Date.now()-lastAttempt<15*60*1000)return;
      try{
        const last=Number(localStorage.getItem(KEY)||'0');
        if(Number.isFinite(last)&&Date.now()-last<WEEK)return;
        const net=readPowerDiagnostics().network;
        if(!net.online||(p.wifiOnly&&net.transport!=='wifi'))return;
        busy=true;lastAttempt=Date.now();
        await sendContribution('weekly',{report:collectDiagnosticReport(ref.current)});
        localStorage.setItem(KEY,String(Date.now()));
      }catch{/* Retry later, no background or offline queue. */}finally{busy=false;}
    };
    const onChanged=()=>{setShow(false);void tick();};
    const onVisible=()=>{if(document.visibilityState==='visible')void tick();};
    const interval=window.setInterval(()=>void tick(),15*60*1000);
    const initial=window.setTimeout(()=>void tick(),8000);
    window.addEventListener(CONTRIBUTION_EVENT,onChanged);document.addEventListener('visibilitychange',onVisible);
    return()=>{window.clearInterval(interval);window.clearTimeout(initial);window.removeEventListener(CONTRIBUTION_EVENT,onChanged);document.removeEventListener('visibilitychange',onVisible);};
  },[]);
  return {show:show&&canPrompt,close:()=>setShow(false)};
}
