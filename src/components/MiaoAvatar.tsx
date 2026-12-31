import {useEffect,useState} from 'react';
import {updateProfile,type User} from 'firebase/auth';
import {Check,ChevronDown} from 'lucide-react';

export const MIAO_AVATARS=[
 ['classic','Classico'],['happy','Felice'],['love','Innamorato'],['wink','Birichino'],['sleepy','Sonnacchioso'],['surprise','Sorpreso'],['curious','Curioso'],['grumpy','Brontolone'],['dark','Notturno'],
 ['nerd','Nerd'],['cool','Cool'],['headphones','Musicale'],['tuxedo','Elegante'],['calico','Tricolore'],['tabby','Tigrato'],['star','Stellare'],['bow','Fiocchetto'],['pirate','Pirata'],
] as const;
type AvatarId=typeof MIAO_AVATARS[number][0];
const PREFIX='https://raw.githubusercontent.com/EviLuzZ/FeedMiao/main/public/miaoavatars/';
const KEY='feedmiao-guest-avatar-v1';
const EVENT='feedmiao-avatar-changed';
function valid(id:unknown):id is AvatarId{return MIAO_AVATARS.some(([key])=>key===id);}
function guest():AvatarId{try{const id=localStorage.getItem(KEY);return valid(id)?id:'classic';}catch{return 'classic';}}
function selected(user:User|null|undefined):AvatarId{
  if(!user)return guest();
  const url=user.photoURL||'';
  const id=url.startsWith(PREFIX)&&url.endsWith('.webp')?url.slice(PREFIX.length,-5):null;
  return valid(id)?id:'classic';
}
function useAvatar(user:User|null|undefined){
  const [,refresh]=useState(0);
  useEffect(()=>{const update=()=>refresh(n=>n+1);window.addEventListener(EVENT,update);return()=>window.removeEventListener(EVENT,update);},[]);
  return selected(user);
}
export function MiaoAvatar({user,className='w-11 h-11'}:{user?:User|null;className?:string}){
  const id=useAvatar(user);
  return <img src={'/miaoavatars/'+id+'.webp'} alt="" className={className+' rounded-full shrink-0 object-cover'}/>;
}
export function MiaoAvatarPicker({user,expanded=false,inline=false}:{user?:User|null;expanded?:boolean;inline?:boolean}){
  const id=useAvatar(user);
  const [open,setOpen]=useState(expanded),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  async function choose(next:AvatarId){
    if(busy)return;setBusy(true);setNotice('');
    try{
      if(user)await updateProfile(user,{photoURL:PREFIX+next+'.webp'});else localStorage.setItem(KEY,next);
      window.dispatchEvent(new Event(EVENT));setNotice('Avatar salvato.');
    }catch{setNotice('Impossibile salvare l’avatar. Riprova.');}finally{setBusy(false);}
  }
  return <section className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] p-3 space-y-3">
    {!inline&&<button type="button" aria-expanded={open} onClick={()=>setOpen(!open)} className="w-full min-h-12 flex items-center gap-3 text-left"><MiaoAvatar user={user}/><span className="flex-1 min-w-0"><strong className="block text-sm">MiaoAvatar</strong><span className="text-xs text-pal-muted dark:text-pal-lilac">{user?'Personalizza la foto del tuo account':'Scegli il tuo gattino'}</span></span><ChevronDown className={'w-5 h-5 shrink-0 '+(open?'rotate-180':'')}/></button>}
    {(inline||open)&&<div className="grid grid-cols-3 sm:grid-cols-6 gap-2">{MIAO_AVATARS.map(([key,label])=><button type="button" disabled={busy} key={key} aria-pressed={id===key} onClick={()=>void choose(key)} className={'relative rounded-xl p-1.5 flex flex-col items-center gap-1 min-w-0 border '+(id===key?'border-pal-royal bg-pal-lilac/30 dark:border-pal-amethyst':'border-transparent')}><img src={'/miaoavatars/'+key+'.webp'} alt="" className="w-full max-w-[78px] aspect-square rounded-full"/>{id===key&&<Check className="absolute top-1 right-1 w-5 h-5 rounded-full bg-pal-royal text-white p-0.5"/>}<span className="text-[11px] break-words text-center">{label}</span></button>)}</div>}
    {notice&&<p role="status" className="text-xs text-pal-muted dark:text-pal-lilac">{notice}</p>}
  </section>;
}
