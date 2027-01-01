import {MiaoChest} from './MiaoChest';
import {AdMobSlot} from './AdMobSlot';
import {useEffect,useState} from 'react';
import {Check,ChevronRight,Clock,Layers,Lock,Pencil,Shield,Swords,Trophy,UserRound} from 'lucide-react';
import {MainSectionHeader} from './MainSectionHeader';
import {sectionIconClass,sectionTabClass,sectionTabsClass} from './SectionControls';
import {levelOf,MAX_QUEST_LEVEL,MISSIONS,missionStatus,normalizeNickname,threshold,totalXP,validNickname,type Period} from '../lib/miaoQuest';
import type {QuestController} from '../hooks/useMiaoQuest';

const cardClass='rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/10 p-4 space-y-3';
const primary='min-h-11 px-3 rounded-xl font-semibold text-sm bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg disabled:opacity-40';
const secondary='min-h-11 px-3 rounded-xl border border-pal-lilac/60 dark:border-white/10 text-pal-royal dark:text-pal-amethyst text-sm font-semibold';
const muted='text-sm text-pal-muted dark:text-pal-lilac';
const fmt=(n:number)=>n.toLocaleString('it-IT');
export function Warrior({level,className='w-20'}:{level:number;className?:string}){
 const n=Math.max(1,Math.min(MAX_QUEST_LEVEL,Math.floor(level)||1)),idx=n-1,j=idx%10;
 if(n>50)return <img src={'/warriors/level-'+n+'.webp'} loading="lazy" decoding="async" alt={'Armatura livello '+n} className={'block shrink-0 rounded-2xl aspect-square object-cover '+className}/>;
 return <span aria-label={'Armatura livello '+level} role="img" className={'block shrink-0 rounded-2xl aspect-square bg-no-repeat '+className} style={{backgroundImage:'url(/warriors/sheet-'+Math.floor(idx/10)+'.webp)',backgroundSize:'540.85% 270.43%',backgroundPosition:([3.95,26.8,49.65,72.7,95.55][j%5])+'% '+(j<5?'8.5':'81.5')+'%'}}/>;
}
function Progress({value,max,label}:{value:number;max:number;label:string}){
 const percentage=max>0?Math.max(0,Math.min(100,value/max*100)):100;
 return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(1,max)} aria-valuenow={Math.min(value,Math.max(1,max))} className="h-2.5 rounded-full bg-pal-lilac/55 dark:bg-white/10 overflow-hidden"><div className="h-full rounded-full bg-pal-royal dark:bg-pal-amethyst transition-[width]" style={{width:percentage+'%'}}/></div>;
}
type Tab='missions'|'avatars'|'cards';
const periods:readonly {id:Period;name:string}[]=[{id:'daily',name:'Giornaliere'},{id:'weekly',name:'Settimanali'},{id:'monthly',name:'Mensili'}];
export function MiaoQuestView({quest}:{quest:QuestController;onAccount?:()=>void}){
 const state=quest.state,profile=state.profile,xp=totalXP(state),level=levelOf(xp),avatar=Math.min(MAX_QUEST_LEVEL,level,profile?.avatar||level);
 const [tab,setTab]=useState<Tab>('missions'),[period,setPeriod]=useState<Period>('daily'),[editing,setEditing]=useState(false),[nick,setNick]=useState('');
 const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{const refresh=()=>setNow(new Date());const timer=setInterval(refresh,30_000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};},[]);
 const tabs:readonly {id:Tab;name:string;icon:typeof Trophy}[]=[{id:'missions',name:'Sfide',icon:Trophy},{id:'avatars',name:'Avatar',icon:Shield},{id:'cards',name:'Carte',icon:Layers}];
 const showEditor=()=>{setNick(profile?.nickname??'');setEditing(true);};
 function selectTab(value:Tab){setTab(value);}
 return <section className="space-y-2.5 pb-2 max-w-3xl mx-auto">
 <MainSectionHeader title="MiaoQuest"/>
  <div aria-label="Sezioni MiaoQuest" className={sectionTabsClass.replace('grid-cols-4','grid-cols-3')}>{tabs.map(({id,name,icon:Icon})=><button type="button" className={sectionTabClass(tab===id)} aria-pressed={tab===id} key={id} onClick={()=>selectTab(id)}><Icon size={16}/>{name}</button>)}</div>
 {!quest.ready?<div className={cardClass}><p className={muted}>Caricamento profilo…</p></div>:<>
 {(editing||!profile)&&<form className={cardClass} onSubmit={e=>{e.preventDefault();if(!validNickname(normalizeNickname(nick)))return;quest.profile(nick);setEditing(false);}}>
 <h2 className="font-editorial text-xl font-bold">Il tuo profilo</h2><p className={muted}>Scegli un nickname per il tuo avventuriero. Attiverai il conteggio dedicato delle letture. Non usare dati personali.</p>{quest.guestAvailable&&<button type="button" className={secondary+' w-full'} onClick={quest.importGuest}>Importa progressi ospite in questo account</button>}
 <label className="block text-sm font-semibold">Nickname<input value={nick} onChange={e=>setNick(e.target.value)} maxLength={24} required className="block mt-1 w-full min-h-11 rounded-xl border border-pal-lilac/60 dark:border-white/15 bg-transparent px-3" placeholder="Il tuo nickname"/></label>
 <div className="flex gap-2"><button type="submit" className={primary+' flex-1'} disabled={!validNickname(normalizeNickname(nick))}>Salva profilo</button>{profile&&<button type="button" className={secondary} onClick={()=>setEditing(false)}>Annulla</button>}</div>
 </form>}
 {profile&&<><div className={cardClass}>
 <div className="flex items-center gap-3"><Warrior level={avatar}/><div className="flex-1 min-w-0"><div className="flex items-center gap-1"><span className={muted+' block truncate'}>{profile.nickname}</span><button type="button" className="min-w-11 min-h-11 flex items-center justify-center text-pal-royal dark:text-pal-amethyst" aria-label="Modifica nickname" onClick={showEditor}><Pencil size={14}/></button></div><div className="font-editorial text-2xl font-bold">Livello {level}</div><div className="text-pal-royal dark:text-pal-amethyst font-semibold">{fmt(xp)} XP totali</div></div><button type="button" className={sectionIconClass} onClick={()=>selectTab('avatars')} aria-label="Armature"><ChevronRight size={22}/></button></div>
 <Progress value={xp-threshold(level)} max={threshold(Math.min(MAX_QUEST_LEVEL,level+1))-threshold(level)} label="Esperienza per il prossimo livello"/>
 <p className={muted}>{level===MAX_QUEST_LEVEL?'Livello massimo raggiunto':fmt(threshold(level+1)-xp)+' XP al livello '+(level+1)}</p>
 {quest.storageError&&<p role="alert" className="text-sm text-red-600 dark:text-red-300">Impossibile salvare i progressi. Libera spazio e riprova.</p>}
 </div>
 {tab==='missions'&&<><AdMobSlot placement="quest"/><div className={sectionTabsClass.replace('grid-cols-4','grid-cols-3')} aria-label="Periodo delle sfide">{periods.map(p=><button key={p.id} type="button" aria-pressed={period===p.id} className={sectionTabClass(period===p.id)} onClick={()=>setPeriod(p.id)}>{p.name}</button>)}</div>
 <div className={cardClass}><div className="flex items-center justify-between"><h2 className="font-editorial text-lg font-bold">Sfide {periods.find(p=>p.id===period)?.name.toLowerCase()}</h2><Clock size={17} className="text-pal-muted"/></div>
 {MISSIONS.filter(m=>m.period===period).map(m=>{const p=missionStatus(state,m,now);return <div key={m.id} className="space-y-2 border-t border-pal-lilac/40 dark:border-white/10 pt-3"><div className="flex justify-between gap-2 items-start"><strong className="text-sm">{m.label}</strong><span className={muted+' tabular-nums whitespace-nowrap'}>{Math.min(p.progress,m.target)}/{m.target}</span></div><Progress value={p.progress} max={m.target} label={m.label}/><div className="flex items-center justify-between"><span className="text-sm font-bold text-pal-royal dark:text-pal-amethyst">+{m.xp} XP</span>{p.claimed?<span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"><Check size={15}/>Completata</span>:p.ready?<button type="button" onClick={()=>quest.claim(m.id)} className={primary+' flex items-center gap-1'}>Riscatta</button>:<span className="text-xs text-pal-muted dark:text-pal-lilac">Automatica</span>}</div></div>;})}
 <p className="text-xs text-pal-muted dark:text-pal-lilac">Gli XP vengono accreditati in automatico al completamento di ogni sfida. Si contano letture in-app di almeno 30 secondi (max 3 min/articolo e 20 min/giorno; rinnovo a mezzanotte UTC).</p></div></>}
 {tab==='cards'&&<MiaoChest key={quest.scope} scope={quest.scope} level={level} claims={state.claims}/>}
 {tab==='avatars'&&<WarriorGallery level={level} avatar={avatar} onSelect={n=>quest.profile(profile.nickname,n===level?0:n)}/>}
 </>}</>}

 </section>;
}
export function WarriorGallery({level,avatar,onSelect}:{level:number;avatar:number;onSelect:(n:number)=>void}){
 return <div className={cardClass}>
  <div className="flex justify-between items-center gap-2"><h2 className="font-editorial text-lg font-bold">Armature MiaoWarrior</h2><strong className="tabular-nums">{Math.min(MAX_QUEST_LEVEL,level)}/{MAX_QUEST_LEVEL}</strong></div>
  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">{Array.from({length:MAX_QUEST_LEVEL},(_,i)=>{
   const n=i+1,locked=n>level;
   return <button key={n} type="button" disabled={locked} aria-pressed={n===avatar} aria-label={'Livello '+n+(locked?' bloccato':'')} onClick={()=>onSelect(n)} className={'relative flex flex-col gap-1 items-center rounded-xl p-1.5 border text-xs '+(n===avatar?'border-pal-royal dark:border-pal-amethyst bg-pal-lilac/25':locked?'border-transparent opacity-50':'border-pal-lilac/50 dark:border-white/10')}>
    <Warrior level={n} className="w-full"/><span className="flex items-center justify-center gap-1 whitespace-nowrap">Lv. {n}{locked&&<Lock size={11}/>}</span>
   </button>;
  })}</div>
 </div>;
}
export function QuestIntro({onSave}:{onSave:(nick:string)=>void}){
 const [nick,setNick]=useState('');
 return <div className="space-y-2"><div className="flex items-center gap-2 font-semibold"><Swords size={20} className="text-pal-royal dark:text-pal-amethyst"/> MiaoQuest</div><p className={muted}>Leggi, completa sfide, raggiungi il livello 100 e sblocca un'armatura per livello. Puoi scegliere il nickname anche più tardi.</p><label className="flex items-center gap-2 rounded-xl border border-pal-lilac/60 px-3 min-h-11"><UserRound size={17}/><input aria-label="Nickname MiaoQuest" value={nick} maxLength={24} onChange={e=>setNick(e.target.value)} placeholder="Nickname (facoltativo)" className="w-full bg-transparent outline-none text-sm"/></label><button type="button" disabled={!validNickname(normalizeNickname(nick))} onClick={()=>onSave(normalizeNickname(nick))} className={secondary+' w-full disabled:opacity-40'}>Salva nickname</button></div>;
}
