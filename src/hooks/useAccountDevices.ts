import { useCallback,useEffect,useRef,useState } from 'react';
import { signOut,type User } from 'firebase/auth';
import { doc,onSnapshot,runTransaction,serverTimestamp } from 'firebase/firestore';
import { auth,db } from '../lib/firebase';
import { APP_VERSION } from '../lib/appInfo';

export type AccountDevice={id:string;label:string;platform:string;appVersion:string;lastSeen:number;lastSync:number;authTime:number;revokedAt:number};
const ID_KEY='feedmiao_device_installation_v1';
const MAX_DEVICES=40;
function installationId():string|null{
  try {
    let id=localStorage.getItem(ID_KEY);
    if(!id||!/^[-a-zA-Z0-9]{20,64}$/.test(id)){
      id=crypto.randomUUID();localStorage.setItem(ID_KEY,id);
    }
    return id;
  }catch{return null;}
}
function info(){
  const native=(window as unknown as {SfogliaNative?:{getTesterDeviceInfo?:()=>string}}).SfogliaNative;
  if(native){
    try{const d=JSON.parse(native.getTesterDeviceInfo?.()||'{}');
      return {label:[d.manufacturer,d.model].filter(x=>typeof x==='string').join(' ').trim().slice(0,100)||'Dispositivo Android',platform:'Android'};
    }catch{return {label:'Dispositivo Android',platform:'Android'};}
  }
  const ua=navigator.userAgent;
  const platform=/iPad|iPhone/i.test(ua)?'iOS':/Android/i.test(ua)?'Android':/Windows/i.test(ua)?'Windows':/Mac/i.test(ua)?'macOS':/Linux/i.test(ua)?'Linux':'Web';
  return {label:platform+' · Browser',platform};
}
function parse(raw:unknown):AccountDevice[]{
  try{
    const rows=JSON.parse(typeof raw==='string'?raw:'[]');
    if(!Array.isArray(rows))return [];
    return rows.filter(x=>x&&typeof x.id==='string'&&/^[-a-zA-Z0-9]{20,64}$/.test(x.id)&&typeof x.label==='string'&&typeof x.platform==='string'&&typeof x.appVersion==='string'&&[x.lastSeen,x.lastSync,x.authTime,x.revokedAt].every(v=>Number.isFinite(v)&&v>=0&&v<8.64e15)).slice(0,MAX_DEVICES);
  }catch{return [];}
}
export function useAccountDevices(user:User|null,verified:boolean,lastSyncedAt:string|null){
 const [id]=useState(installationId);
 const [registry,setRegistry]=useState<{uid:string|null;devices:AccountDevice[]}>({uid:null,devices:[]});
 const [status,setStatus]=useState<'inactive'|'loading'|'ready'|'unavailable'>('inactive');
 const [retry,setRetry]=useState(0);
 const lastSync=useRef(lastSyncedAt);lastSync.current=lastSyncedAt;
 const uid=user?.uid??null;
 const initialSync=Boolean(lastSyncedAt);
 useEffect(()=>{
   setRegistry({uid,devices:[]});if(!uid||!verified||!id||!user){setStatus('inactive');return;}
   setStatus('loading');let closed=false,checking=false,authTime=0;
   const path=doc(db,'users',uid,'sync','devices');
   const current=()=>!closed&&auth.currentUser?.uid===uid;
   const logout=()=>{if(current())void signOut(auth).catch(()=>setStatus('unavailable'));};
   const unsub=onSnapshot(path,s=>{
     if(!current())return;
     const rows=parse(s.data()?.stateJson);
     setRegistry({uid,devices:rows});
     const own=rows.find(x=>x.id===id);
     if(!s.metadata.fromCache&&authTime&&own?.revokedAt&&own.authTime>=authTime)logout();
   },()=>{if(current())setStatus('unavailable');});
   const register=async()=>{
     if(!current()||checking||document.visibilityState==='hidden')return;
     checking=true;
     try {
       const token=await user.getIdTokenResult();
       authTime=Math.floor(Date.parse(token.authTime)/1000);
       if(!Number.isFinite(authTime)||!current())return;
       const result=await runTransaction(db,async tx=>{
         const snap=await tx.get(path);
         if(!current())throw Error('Account changed');
         const rows=parse(snap.data()?.stateJson),own=rows.find(x=>x.id===id);
         if(own?.revokedAt&&own.authTime>=authTime)return false;
         if(!own&&rows.length>=MAX_DEVICES)throw Error('Device limit');
         const now=Date.now();
         const entry={id,...info(),appVersion:APP_VERSION,lastSeen:now,lastSync:Date.parse(lastSync.current||'')||own?.lastSync||0,authTime,revokedAt:0};
         tx.set(path,{ownerId:uid,stateJson:JSON.stringify([...rows.filter(x=>x.id!==id),entry]),updatedAt:serverTimestamp()});
         return true;
       });
       if(!current())return;
       if(!result){logout();return;}
       setStatus('ready');
     }catch{if(current())setStatus('unavailable');}finally{checking=false;}
   };
   void register();
   const timer=setInterval(register,15*60_000);
   let lastWake=0;
   const wake=()=>{if(document.visibilityState==='visible'&&Date.now()-lastWake>60_000){lastWake=Date.now();void register();}};
   document.addEventListener('visibilitychange',wake);
   return()=>{closed=true;unsub();clearInterval(timer);document.removeEventListener('visibilitychange',wake);};
 },[uid,user,verified,id,retry,initialSync]);
 const dissociate=useCallback(async(target:string)=>{
   if(!uid||!id||auth.currentUser?.uid!==uid)return false;
   try{
     const path=doc(db,'users',uid,'sync','devices');
     return await runTransaction(db,async tx=>{
       const snap=await tx.get(path);
       if(auth.currentUser?.uid!==uid)return false;
       const rows=parse(snap.data()?.stateJson);
       if(!rows.some(x=>x.id===target&&!x.revokedAt))return false;
       tx.set(path,{ownerId:uid,stateJson:JSON.stringify(rows.map(x=>x.id===target?{...x,revokedAt:Date.now()}:x)),updatedAt:serverTimestamp()});
       return true;
     });
   }catch{return false;}
 },[uid,id]);
 return {id,devices:(registry.uid===uid?registry.devices:[]).filter(x=>!x.revokedAt).sort((a,b)=>a.id===id?-1:b.id===id?1:b.lastSeen-a.lastSeen),status,dissociate,retry:()=>setRetry(n=>n+1)};
}
export type AccountDevices=ReturnType<typeof useAccountDevices>;
