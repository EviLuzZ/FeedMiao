import {useState,type ReactNode} from 'react';
import {ArrowRight,Check,CloudSun,Heart,Palette,Rss,Sparkles,X} from 'lucide-react';
import type {User} from 'firebase/auth';
import {useBackHandler} from '../lib/backNavigation';
import {APP_VERSION} from '../lib/appInfo';
import {SUGGESTED_FEEDS,type ThemeMode} from '../types/feed';
import type {StarterFeedInput} from './WelcomeOnboarding';
import {AppIcon} from './FeedMiaoLogo';
import {MiaoAvatarPicker} from './MiaoAvatar';
import {ContributionConsent} from './ContributionConsent';
import {readContribution} from '../lib/contributionPrefs';

function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
  useBackHandler(true,124,()=>{onClose();return true;});
  return <div className="fixed inset-0 z-[80] bg-black/45 flex items-center justify-center p-4" data-no-pull-refresh><section role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-[440px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card p-5 space-y-4"><header className="flex items-center gap-3"><AppIcon width={44} height={44} className="w-11 h-11 shrink-0"/><h2 className="font-editorial text-xl font-bold flex-1">{title}</h2><button aria-label="Chiudi" type="button" onClick={onClose} className="w-11 h-11 flex items-center justify-center"><X className="w-5 h-5"/></button></header>{children}</section></div>;
}
const primary='w-full min-h-12 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm flex items-center justify-center gap-2';
export function ChangelogDialog({onClose}:{onClose:()=>void}){
  const entries=[
    {Icon:Heart,title:'MiaoAvatar',detail:'18 gattini per personalizzare il tuo account.'},
    {Icon:CloudSun,title:'MiaoMeteo',detail:'Il gatto di Oggi cambia con il meteo della tua città.'},
    {Icon:Sparkles,title:'Benvenuto e novità',detail:'Configurazione iniziale guidata e changelog dopo gli aggiornamenti.'},
    {Icon:Check,title:'Diagnostica più semplice',detail:'Contributo volontario e report completi automatici, senza esportazioni manuali.'},
  ];
  return <Modal title={'Novità di FeedMiao '+APP_VERSION} onClose={onClose}><div className="space-y-3">{entries.map(({Icon,title,detail})=><div key={title} className="flex gap-3 items-start"><span className="w-10 h-10 rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0"><Icon className="w-5 h-5"/></span><div><h3 className="font-semibold text-sm">{title}</h3><p className="text-sm text-pal-muted dark:text-pal-lilac">{detail}</p></div></div>)}</div><button type="button" className={primary} onClick={onClose}>Fantastico, iniziamo <ArrowRight className="w-4 h-4"/></button></Modal>;
}
const packs=[{name:'Notizie',ids:['feed_ilpost','feed_ansa','feed_internazionale']},{name:'Tecnologia',ids:['feed_wired_it','feed_hdblog','feed_theverge']},{name:'Scienza',ids:['feed_lescienze']},{name:'Design',ids:['feed_dezeen']}];
export function SetupWizard({user,theme,onTheme,onAddFeeds,onClose}:{user?:User|null;theme:ThemeMode;onTheme:(theme:ThemeMode)=>void;onAddFeeds:(feeds:StarterFeedInput[])=>void;onClose:(skip:boolean)=>void}){
  const [step,setStep]=useState(0),[selected,setSelected]=useState<string[]>([]),[added,setAdded]=useState(false);
  const close=()=>onClose(true);
  function next(){
    if(step===1&&!added&&selected.length){const ids=new Set(packs.filter(p=>selected.includes(p.name)).flatMap(p=>p.ids));onAddFeeds(SUGGESTED_FEEDS.filter(f=>ids.has(f.id)));setAdded(true);}
    if(step===3)onClose(false);else setStep(n=>n+1);
  }
  return <Modal title={['Fai tuo FeedMiao','Le tue fonti','Il tuo MiaoAvatar','Ultimo passo'][step]} onClose={close}>
    <div className="flex gap-1">{[0,1,2,3].map(n=><span key={n} className={'flex-1 h-1.5 rounded-full '+(n<=step?'bg-pal-royal dark:bg-pal-amethyst':'bg-pal-lilac/50')}/>)}</div>
    {step===0&&<div className="space-y-3"><p className="text-sm text-pal-muted dark:text-pal-lilac">Scegli l’aspetto che preferisci. Potrai cambiarlo quando vuoi.</p>{([['auto','Sistema'],['light','Chiaro'],['dark','Scuro']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={theme===id} onClick={()=>onTheme(id)} className={'w-full min-h-12 px-3 rounded-xl border flex items-center gap-3 '+(theme===id?'border-pal-royal bg-pal-lilac/30 dark:border-pal-amethyst':'border-pal-lilac/50')}><Palette className="w-5 h-5"/>{label}{theme===id&&<Check className="ml-auto w-5 h-5"/>}</button>)}</div>}
    {step===1&&<div className="space-y-3"><p className="text-sm text-pal-muted dark:text-pal-lilac">Aggiungi, se vuoi, alcuni siti suggeriti. Puoi sempre aggiungerne altri da Seguiti.</p>{packs.map(p=><button key={p.name} type="button" disabled={added} aria-pressed={selected.includes(p.name)} onClick={()=>setSelected(old=>old.includes(p.name)?old.filter(x=>x!==p.name):[...old,p.name])} className={'w-full min-h-12 px-3 rounded-xl border flex items-center gap-3 '+(selected.includes(p.name)?'border-pal-royal bg-pal-lilac/30 dark:border-pal-amethyst':'border-pal-lilac/50')}><Rss className="w-4 h-4"/>{p.name}{selected.includes(p.name)&&<Check className="ml-auto w-5 h-5"/>}</button>)}</div>}
    {step===2&&<MiaoAvatarPicker user={user} expanded/>}
    {step===3&&<div className="space-y-3"><p className="text-sm text-pal-muted dark:text-pal-lilac">Se vuoi, impara le gesture e scegli se contribuire alla diagnostica. Account e meteo sono configurabili in seguito da Opzioni e Oggi.</p>{!readContribution().decided&&<ContributionConsent embedded/>}</div>}
    <button type="button" onClick={next} className={primary}>{step===3?'Inizia a usare FeedMiao':'Continua'} <ArrowRight className="w-4 h-4"/></button>
    <div className="flex justify-between"><button type="button" onClick={()=>setStep(n=>Math.max(0,n-1))} disabled={step===0} className="min-h-11 px-2 text-sm disabled:opacity-30">Indietro</button><button type="button" onClick={close} className="min-h-11 px-2 text-sm">Salta configurazione</button></div>
  </Modal>;
}
