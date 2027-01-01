import {useCallback,useEffect,useRef,useState} from 'react';
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
import {db,auth} from '../lib/firebase';
import {QUEST_ENABLED} from '../lib/questFlags';
import {addQuestRead,blankQuest,claimQuest,claimReadyQuests,mergeQuest,normalizeQuest,setQuestProfile,validNickname,normalizeNickname,type QuestState} from '../lib/miaoQuest';
export type QuestSyncStatus='guest'|'local'|'syncing'|'synced'|'unavailable';
const key=(scope:string)=>'feedmiao_quest_v2_'+scope;
export function loadQuest(scope:string):QuestState{
 try {const raw=localStorage.getItem(key(scope));if(raw)return normalizeQuest(JSON.parse(raw));
 // Import the old nickname only: simulated XP and simulated cards are not real achievements.
 const old=JSON.parse(localStorage.getItem('feedmiao-quest-profile-v1')??'null');const nickname=normalizeNickname(old?.nickname);
 return scope==='guest'&&validNickname(nickname)?setQuestProfile(blankQuest(),nickname):blankQuest();
 } catch{return blankQuest();}
}
function persist(scope:string,state:QuestState){try{localStorage.setItem(key(scope),JSON.stringify(state));return true;}catch{return false;}}
export function useMiaoQuest(uid:string|null,verified:boolean,authReady:boolean,syncEnabled:boolean){
 const scope=uid?'account_'+uid:'guest';
 const [stored,setStored]=useState(()=>({scope,state:QUEST_ENABLED?loadQuest(scope):blankQuest()}));
 const ref=useRef(stored);const [sync,setSync]=useState<QuestSyncStatus>('local');const [storageError,setStorageError]=useState(false);const [attempt,setAttempt]=useState(0);
 const [manualScope,setManualScope]=useState<string|null>(null);
 const blocked=useRef<string|null>(null);
 useEffect(()=>{
   if(!QUEST_ENABLED)return;
   const loaded=loadQuest(scope);
   const claimed=claimReadyQuests(loaded);
   if(claimed!==loaded)persist(scope,claimed);
   const next={scope,state:claimed};
   ref.current=next;setStored(next);setSync(uid?'local':'guest');setStorageError(false);setManualScope(null);blocked.current=null;
 },[scope,uid]);
 const change=useCallback((fn:(s:QuestState)=>QuestState)=>{
   if(!QUEST_ENABLED||!authReady||ref.current.scope!==scope)return;
   const s=ref.current.state,next=fn(s);if(s===next)return;
   if(!persist(scope,next)){setStorageError(true);return;}setStorageError(false);setSync('local');
   const item={scope,state:next};ref.current=item;setStored(item);
 },[scope,authReady]);
 // Periodic pull while open, not in the background. A failed permission check pauses until Retry.
 useEffect(()=>{if(!QUEST_ENABLED||!uid||!verified||!authReady||!syncEnabled)return;const tick=()=>{if(document.visibilityState==='visible'&&blocked.current!==scope)setAttempt(n=>n+1);};const timer=setInterval(tick,120_000);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};},[scope,uid,verified,authReady,syncEnabled]);
 const retry=useCallback(()=>{blocked.current=null;setManualScope(scope);setAttempt(n=>n+1);},[scope]);
 useEffect(()=>{
   if(!QUEST_ENABLED||!uid||!verified||!authReady||(!syncEnabled&&manualScope!==scope)||stored.scope!==scope||blocked.current===scope)return;
   let cancelled=false;
   const timer=setTimeout(async()=>{
     if(auth.currentUser?.uid!==uid||cancelled)return;
     setSync('syncing');
     try{
       const merged=await runTransaction(db,async tx=>{
         const path=doc(db,'users',uid,'sync','quest');const snap=await tx.get(path);
         if(cancelled||auth.currentUser?.uid!==uid)throw new Error('Account changed');
         const local=ref.current.scope===scope?ref.current.state:stored.state;
         const remote=snap.exists()?normalizeQuest(JSON.parse(snap.data().stateJson)):blankQuest();
         const next=claimReadyQuests(mergeQuest(local,remote));const json=JSON.stringify(next);
         if(json.length>240000)throw new Error('Quest storage limit');
         if(next.profile&&json!==snap.data()?.stateJson)tx.set(path,{ownerId:uid,stateJson:json,updatedAt:serverTimestamp()});
         return next;
       });
       if(cancelled||ref.current.scope!==scope||auth.currentUser?.uid!==uid)return;
       // If a reading or claim arrived during the transaction, keep it and sync it next.
       const next=claimReadyQuests(mergeQuest(ref.current.state,merged));
       if(JSON.stringify(next)!==JSON.stringify(ref.current.state)){
         if(!persist(scope,next)){setStorageError(true);setSync('local');return;}
         const item={scope,state:next};ref.current=item;setStored(item);
       }
       setSync('synced');
     }catch{if(!cancelled&&ref.current.scope===scope){blocked.current=scope;setSync('unavailable');}}finally{if(!cancelled&&manualScope===scope)setManualScope(null);}
   },1200);
   return()=>{cancelled=true;clearTimeout(timer);};
 },[scope,uid,verified,authReady,syncEnabled,manualScope,stored,attempt]);
 return {
   scope,state:stored.scope===scope?stored.state:blankQuest(),guestAvailable:QUEST_ENABLED&&!!uid&&!stored.state.profile&&!!loadQuest('guest').profile,importGuest:()=>{if(uid)change(s=>s.profile?s:claimReadyQuests(loadQuest('guest')));},ready:authReady&&stored.scope===scope,sync:uid?sync:'guest' as QuestSyncStatus,cloudEnabled:syncEnabled,storageError,retry,
   profile:(nick:string,avatar?:number)=>change(s=>claimReadyQuests(setQuestProfile(s,nick,avatar??s.profile?.avatar??0))),
   read:(article:string,source:string,seconds:number)=>change(s=>claimReadyQuests(addQuestRead(s,article,source,seconds))),
   claim:(id:string)=>change(s=>claimQuest(s,id)),
 };
}
export type QuestController=ReturnType<typeof useMiaoQuest>;
