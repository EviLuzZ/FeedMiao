import {useState} from 'react';
import {MainSectionHeader} from './MainSectionHeader';
import {Pencil} from 'lucide-react';
const KEY='feedmiao-quest-profile-v1';
function readProfile(){try{return JSON.parse(localStorage.getItem(KEY)||'null') as {nickname:string;ranking:boolean}|null}catch{return null}}
export function PremiumQuestView(){
 const [profile,setProfile]=useState(readProfile),[editing,setEditing]=useState(!profile),[nick,setNick]=useState(profile?.nickname||''),[ranking,setRanking]=useState(profile?.ranking||false),[revision,setRevision]=useState(0);
 return <section className="space-y-3"><MainSectionHeader title="MiaoQuest" actions={<button type="button" aria-label="Modifica nickname" className="min-w-11 min-h-11 grid place-items-center text-pal-royal dark:text-pal-lilac" onClick={()=>setEditing(v=>!v)}><Pencil size={20}/></button>}/>
 {editing&&<form className="rounded-2xl bg-white dark:bg-pal-dark-card p-4 space-y-3" onSubmit={e=>{e.preventDefault();const p={nickname:nick.trim(),ranking};if(!p.nickname)return;try{localStorage.setItem(KEY,JSON.stringify(p));}catch{}setProfile(p);setEditing(false);setRevision(n=>n+1);}}><label className="block text-sm font-semibold">Il tuo nickname<input className="block w-full min-h-11 rounded-xl border border-pal-lilac px-3 mt-2 bg-transparent" value={nick} maxLength={24} required onChange={e=>setNick(e.target.value)}/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ranking} onChange={e=>setRanking(e.target.checked)}/> Mostra la classifica simulata</label><p className="text-xs text-pal-muted">Il profilo e i progressi sono solo locali in questa beta.</p><button className="rounded-xl bg-pal-royal text-white min-h-11 w-full">Salva nickname</button></form>}
 <iframe key={revision} title="Sfide e collezione MiaoQuest" src="/premium-preview.html" className="block w-full border-0 rounded-2xl" style={{height:'calc(100dvh - 180px)',minHeight:340}}/>
 </section>
}