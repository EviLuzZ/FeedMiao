import {useEffect,useRef,useState} from 'react';
import {doc,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
import {auth,db} from '../lib/firebase';
import {applyBooksCloud,diffBooks,mergeBooksPatches,normalizeBooksCloud,normalizeBooksPatches,seedBooks,type BooksCloud,type BooksPatch} from '../lib/miaoBooksSync';
import type {BookState} from '../lib/miaoBooks';
const key=(uid:string)=>'feedmiao_miaobooks_pending_'+uid;
const opt=(uid:string)=>'feedmiao_miaobooks_cloud_'+uid;
const enabledFor=(uid:string|null)=>{try{return !!uid&&localStorage.getItem(opt(uid))==='1';}catch{return false;}};
const load=(uid:string)=>{try{return normalizeBooksPatches(JSON.parse(localStorage.getItem(key(uid))||'[]'));}catch{return [];}};
const persist=(uid:string,patches:BooksPatch[])=>{try{localStorage.setItem(key(uid),JSON.stringify(patches));return true;}catch{return false;}};
export function useMiaoBooksSync(uid:string|null,allowed:boolean,state:BookState,apply:(next:BookState)=>void){
 const [option,setOption]=useState(()=>({uid,enabled:enabledFor(uid)})),[status,setStatus]=useState('Locale');
 const latest=useRef(state);latest.current=state;const onApply=useRef(apply);onApply.current=apply;
 const remote=useRef<BooksCloud|null>(null);const pending=useRef<{uid:string|null;patches:BooksPatch[]}>({uid:null,patches:[]});const inFlight=useRef(false);const timer=useRef<ReturnType<typeof setTimeout>|null>(null);const run=useRef<()=>void>(()=>{});
 const enabled=option.uid===uid&&option.enabled;
 useEffect(()=>{setOption({uid,enabled:enabledFor(uid)});pending.current={uid,patches:uid?load(uid):[]};remote.current=null;setStatus('Locale');},[uid]);
 function reconcile(base:BookState){if(!remote.current)return;const next=applyBooksCloud(base,mergeBooksPatches(remote.current,pending.current.patches));if(JSON.stringify(next)!==JSON.stringify(base))onApply.current(next);}
 function enqueue(patches:BooksPatch[]){if(!uid||!allowed||!enabled||pending.current.uid!==uid||!patches.length)return;const next=[...pending.current.patches,...patches];if(next.length>1200||!persist(uid,next)){setStatus('Coda locale piena');return;}pending.current.patches=next;setStatus('Da sincronizzare');if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>run.current(),1200);}
 function toggle(){if(!uid||!allowed)return;try{localStorage.setItem(opt(uid),enabled?'0':'1');setOption({uid,enabled:!enabled});if(!enabled){const next=[...load(uid),...seedBooks(latest.current)];if(persist(uid,next)){pending.current={uid,patches:next};}else setStatus('Spazio locale insufficiente');}}catch{setStatus('Spazio locale insufficiente');}}
 useEffect(()=>{
  if(!uid||!allowed||!enabled||pending.current.uid!==uid){run.current=()=>{};return;}
  let active=true;const path=doc(db,'users',uid,'sync','miaobooks');let blocked=false;
  async function flush(){
   if(!active||blocked||inFlight.current||pending.current.uid!==uid||auth.currentUser?.uid!==uid||!navigator.onLine||!pending.current.patches.length)return;
   const batch=[...pending.current.patches];inFlight.current=true;setStatus('Sincronizzazione…');
   try{
    const merged=await runTransaction(db,async tx=>{const snap=await tx.get(path);if(!active||auth.currentUser?.uid!==uid)throw Error('Account cambiato');const existing=snap.exists()?normalizeBooksCloud(JSON.parse(snap.data().stateJson)):normalizeBooksCloud(null);const next=mergeBooksPatches(existing,batch),json=JSON.stringify(next);if(json.length>180000)throw Error('Limite cloud');tx.set(path,{ownerId:uid,stateJson:json,updatedAt:serverTimestamp()});return next;});
    if(!active||auth.currentUser?.uid!==uid||pending.current.uid!==uid)return;
    const rest=pending.current.patches.slice(batch.length);if(!persist(uid!,rest)){setStatus('Coda locale non salvata');return;}pending.current.patches=rest;remote.current=merged;reconcile(latest.current);setStatus(rest.length?'Da sincronizzare':'Sincronizzato');
   }catch(e){if(active){blocked=typeof e==='object'&&e!==null&&'code' in e&&e.code==='permission-denied';setStatus(blocked?'Sincronizzazione non disponibile':'Da sincronizzare');}}
   finally{inFlight.current=false;}
  }
  run.current=()=>{void flush();};
  const unsub=onSnapshot(path,snap=>{if(!active||auth.currentUser?.uid!==uid||snap.metadata.hasPendingWrites)return;try{remote.current=snap.exists()?normalizeBooksCloud(JSON.parse(snap.data().stateJson)):normalizeBooksCloud(null);reconcile(latest.current);if(!pending.current.patches.length)setStatus('Sincronizzato');else void flush();}catch{setStatus('Dati cloud non validi');}},()=>{blocked=true;setStatus('Sincronizzazione non disponibile');});
  const tick=()=>{if(document.visibilityState==='visible')void flush();};const interval=setInterval(tick,20000);window.addEventListener('online',tick);document.addEventListener('visibilitychange',tick);void flush();
  return()=>{active=false;unsub();clearInterval(interval);window.removeEventListener('online',tick);document.removeEventListener('visibilitychange',tick);if(timer.current)clearTimeout(timer.current);run.current=()=>{};};
 },[uid,allowed,enabled]);
 // A document imported on a second device receives its remote metadata after import.
 const ids=state.imports.map(b=>b.id).join('|');
 useEffect(()=>{if(enabled&&allowed)reconcile(latest.current);},[ids,enabled,allowed]);
 return {enabled,status,available:!!uid&&allowed,toggle,record:(before:BookState,after:BookState)=>enqueue(diffBooks(before,after))};
}
