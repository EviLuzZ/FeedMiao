import {useState,type ReactNode} from 'react';
import {ArrowRight,Bell,Check,Layers,Moon,Sparkles,X} from 'lucide-react';
import type {User} from 'firebase/auth';
import {useBackHandler} from '../lib/backNavigation';
import {getNotificationPermissionState,requestNotificationPermission} from '../lib/notifications';
import {APP_VERSION} from '../lib/appInfo';
import type {ThemeMode} from '../types/feed';
import {StarterFeedPicker} from './StarterFeedPicker';
import type {StarterFeedInput} from './WelcomeOnboarding';
import {QuestIntro} from './MiaoQuestView';
import {AppIcon} from './FeedMiaoLogo';
import {MiaoAvatarPicker} from './MiaoAvatar';
import {DashboardModuleOrder} from './DashboardModuleOrder';
import {readContribution} from '../lib/contributionPrefs';
import {WeatherPreferencesPanel} from './MiaoWeather';
import {GestureOverview} from './GestureTutorial';
import {loadGesturePreferences} from '../lib/articleGestures';
import {ContributionConsent} from './ContributionConsent';
import {activeDashboardPreset,dashboardPreset,type DashboardPreferences} from '../lib/dashboardPrefs';

function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
  useBackHandler(true,124,()=>{onClose();return true;});
  return <div className="fixed inset-0 z-[80] bg-black/45 flex items-center justify-center p-4" data-no-pull-refresh><section role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-[440px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card p-5 space-y-4"><header className="flex items-center gap-3"><AppIcon width={44} height={44} className="w-11 h-11 shrink-0"/><h2 className="font-editorial text-xl font-bold flex-1">{title}</h2><button aria-label="Chiudi" type="button" onClick={onClose} className="w-11 h-11 flex items-center justify-center"><X className="w-5 h-5"/></button></header>{children}</section></div>;
}
const primary='w-full min-h-12 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm flex items-center justify-center gap-2';
export function ChangelogDialog({onClose}:{onClose:()=>void}){
  const entries=[
    {Icon:Sparkles,title:'20 nuove MiaoCards',detail:'Scopri L’Aldilà e Magia: l’album arriva a 30 carte, con nuovi personaggi, pose e ambientazioni.'},
    {Icon:Layers,title:'Album per categorie',detail:'Sfoglia Cyberpunk, L’Aldilà e Magia e controlla i progressi di ogni collezione. Le carte già ottenute restano nel tuo album.'},
    {Icon:Moon,title:'Logo in modalità Dark',detail:'Dimensione percepita più uniforme rispetto alla modalità Light, sia nell’app sia nell’icona adattiva Android.'},
  ];
  return <Modal title={'Novità di FeedMiao '+APP_VERSION} onClose={onClose}><div className="space-y-3">{entries.map(({Icon,title,detail})=><div key={title} className="flex gap-3 items-start"><span className="w-10 h-10 rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0"><Icon className="w-5 h-5"/></span><div><h3 className="font-semibold text-sm">{title}</h3><p className="text-sm text-pal-muted dark:text-pal-lilac">{detail}</p></div></div>)}</div><button type="button" className={primary} onClick={onClose}>Fantastico, iniziamo <ArrowRight className="w-4 h-4"/></button></Modal>;
}
export function SetupWizard({user,theme,onTheme,onAddFeeds,prefs,onPrefs,onQuestProfile,onClose}:{user?:User|null;theme:ThemeMode;onTheme:(theme:ThemeMode)=>void;onAddFeeds:(feeds:StarterFeedInput[])=>void;prefs:DashboardPreferences;onPrefs:(next:DashboardPreferences)=>void;onQuestProfile?:(nickname:string)=>void;onClose:(skip:boolean)=>void}){
  const [step,setStep]=useState(0);
  const [needsDiagnostic]=useState(()=>!readContribution().decided);
  const close=()=>onClose(true);
  const next=()=>{
    if(step===4&&!needsDiagnostic){onClose(false);return;}
    setStep(n=>Math.min(5,n+1));
  };
  return <Modal key={step} title={['Fai tuo FeedMiao','Le tue fonti','Personalizza Oggi','MiaoMeteo','Impara le gesture','Aiutaci a migliorare FeedMiao'][step]} onClose={close}>
    <div className="flex gap-1" aria-label={`Passaggio ${step+1} di ${needsDiagnostic?6:5}`}>{(needsDiagnostic?[0,1,2,3,4,5]:[0,1,2,3,4]).map(n=><span key={n} className={'flex-1 h-1.5 rounded-full '+(n<=step?'bg-pal-royal dark:bg-pal-amethyst':'bg-pal-lilac/50')}/>)}</div>
    {step===0&&<div className="space-y-3"><p className="text-sm text-pal-muted dark:text-pal-lilac">Scegli il tema e, se vuoi, il tuo avatar.</p><div className="grid grid-cols-3 gap-1.5">{([['auto','Sistema'],['light','Chiaro'],['dark','Scuro']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={theme===id} onClick={()=>onTheme(id)} className={'min-h-12 px-1 rounded-xl border flex items-center justify-center gap-1 text-xs '+(theme===id?'border-pal-royal bg-pal-lilac/30 dark:border-pal-amethyst':'border-pal-lilac/50')}>{theme===id&&<Check className="w-4 h-4 shrink-0"/>}{label}</button>)}</div><MiaoAvatarPicker user={user}/>{onQuestProfile&&<QuestIntro onSave={onQuestProfile}/>}</div>}
    {step===1&&<StarterFeedPicker onAdd={onAddFeeds} onContinue={()=>setStep(2)}/>}
    {step===2&&<div className="space-y-3"><p className="text-sm text-pal-muted dark:text-pal-lilac">Scegli cosa vedere in Oggi. Puoi cambiare tutto in seguito con l’icona dei cursori.</p><div className="grid grid-cols-3 gap-1.5">{([['essential','Essenziale'],['reader','Lettura'],['multimedia','Multimedia']] as const).map(([id,label])=><button key={id} type="button" aria-pressed={activeDashboardPreset(prefs)===id} onClick={()=>onPrefs(dashboardPreset(id))} className={`min-h-12 rounded-xl border text-xs font-medium ${activeDashboardPreset(prefs)===id?'border-pal-royal bg-pal-lilac/30 dark:border-pal-amethyst':'border-pal-lilac/50'}`}>{label}</button>)}</div><details className="rounded-xl border border-pal-lilac/50 p-3"><summary className="text-sm font-semibold cursor-pointer">Scegli e ordina i moduli</summary><DashboardModuleOrder prefs={prefs} onChange={onPrefs}/></details><p className="text-xs text-pal-muted dark:text-pal-lilac">L’account è configurabile in seguito.</p></div>}
    {step===3&&<WeatherPreferencesPanel/>}
    {step===4&&<GestureOverview preferences={loadGesturePreferences()}/>}
    {step===5&&<ContributionConsent embedded onboarding onFinished={()=>onClose(false)}/>}
    {step!==1&&step!==5&&<button type="button" onClick={next} className={primary}>{step===4&&!needsDiagnostic?'Fine configurazione':'Continua'} <ArrowRight className="w-4 h-4"/></button>}
    {step!==5&&<div className="flex justify-between"><button type="button" onClick={()=>setStep(n=>Math.max(0,n-1))} disabled={step===0} className="min-h-11 px-2 text-sm disabled:opacity-30">Indietro</button><button type="button" onClick={close} className="min-h-11 px-2 text-sm">Salta configurazione</button></div>}
  </Modal>;
}


export function NotificationSetupDialog({onChoice}:{onChoice:(enabled:boolean)=>void}){
 const choose=(enabled:boolean)=>{if(enabled&&getNotificationPermissionState()!=='granted')void requestNotificationPermission();onChoice(enabled);};
 return <Modal title="Attiva le notifiche" onClose={()=>choose(false)}><div className="flex items-center gap-3"><Bell size={32} className="text-pal-royal dark:text-pal-amethyst shrink-0"/><p className="text-sm text-pal-muted dark:text-pal-lilac">Ricevi avvisi per le notizie, i tag e le offerte che segui. Puoi cambiare scelta nelle Opzioni.</p></div><button type="button" className={primary} onClick={()=>choose(true)}>Attiva notifiche</button><button type="button" className="w-full min-h-11 text-sm" onClick={()=>choose(false)}>Non ora</button></Modal>;
}
