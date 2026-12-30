import {useState,type ReactNode} from 'react';
import {ArrowRight,Check,CloudSun,Palette,Rss,Sparkles,X} from 'lucide-react';
import type {User} from 'firebase/auth';
import {useBackHandler} from '../lib/backNavigation';
import {APP_VERSION} from '../lib/appInfo';
import type {ThemeMode} from '../types/feed';
import {StarterFeedPicker} from './StarterFeedPicker';
import type {StarterFeedInput} from './WelcomeOnboarding';
import {AppIcon} from './FeedMiaoLogo';
import {MiaoAvatarPicker} from './MiaoAvatar';
import {DashboardModuleOrder} from './DashboardModuleOrder';
import {readContribution,saveContribution} from '../lib/contributionPrefs';
import {nativeServices} from '../lib/nativeServices';
import {activeDashboardPreset,dashboardPreset,type DashboardPreferences} from '../lib/dashboardPrefs';

function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
  useBackHandler(true,124,()=>{onClose();return true;});
  return <div className="fixed inset-0 z-[80] bg-black/45 flex items-center justify-center p-4" data-no-pull-refresh><section role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-[440px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card p-5 space-y-4"><header className="flex items-center gap-3"><AppIcon width={44} height={44} className="w-11 h-11 shrink-0"/><h2 className="font-editorial text-xl font-bold flex-1">{title}</h2><button aria-label="Chiudi" type="button" onClick={onClose} className="w-11 h-11 flex items-center justify-center"><X className="w-5 h-5"/></button></header>{children}</section></div>;
}
const primary='w-full min-h-12 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm flex items-center justify-center gap-2';
export function ChangelogDialog({onClose}:{onClose:()=>void}){
  const entries=[
    {Icon:CloudSun,title:'Lettore più pulito',detail:'Barra fissa in basso, lettura riprendibile, modalità immersiva e contenuti più pertinenti.'},
    {Icon:Palette,title:'Configurazione rapida',detail:'Riordino dei moduli tramite trascinamento e consenso facoltativo più semplice.'},
    {Icon:Sparkles,title:'MiaoMeteo e logo',detail:'Nuova icona di avvio e aggiornamento alla scadenza della cache.'},
    {Icon:Rss,title:'Tag e YouTube',detail:'Centro di controllo tag, ricerca Telegram e apertura nativa dei video.'},
  ];
  return <Modal title={'Novità di FeedMiao '+APP_VERSION} onClose={onClose}><div className="space-y-3">{entries.map(({Icon,title,detail})=><div key={title} className="flex gap-3 items-start"><span className="w-10 h-10 rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst flex items-center justify-center shrink-0"><Icon className="w-5 h-5"/></span><div><h3 className="font-semibold text-sm">{title}</h3><p className="text-sm text-pal-muted dark:text-pal-lilac">{detail}</p></div></div>)}</div><button type="button" className={primary} onClick={onClose}>Fantastico, iniziamo <ArrowRight className="w-4 h-4"/></button></Modal>;
}
export function SetupWizard({user,theme,onTheme,onAddFeeds,prefs,onPrefs,onClose}:{user?:User|null;theme:ThemeMode;onTheme:(theme:ThemeMode)=>void;onAddFeeds:(feeds:StarterFeedInput[])=>void;prefs:DashboardPreferences;onPrefs:(next:DashboardPreferences)=>void;onClose:(skip:boolean)=>void}){
  const [step,setStep]=useState(0);
  const [diagnostic,setDiagnostic]=useState(readContribution);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const close=()=>{if(!busy)onClose(true);};
  const next=async()=>{
    if(step!==2){setStep(n=>n+1);return;}
    if(diagnostic.decided){onClose(false);return;}
    setBusy(true);setError(false);
    const ok=await saveContribution(diagnostic);
    setBusy(false);
    if(ok||(!diagnostic.crashes&&!diagnostic.weekly))onClose(false);
    else setError(true);
  };
  return <Modal title={['Fai tuo FeedMiao','Le tue fonti','Personalizza Oggi'][step]} onClose={close}>
    <div className="flex gap-1" aria-label={`Passaggio ${step+1} di 3`}>{[0,1,2].map(n=><span key={n} className={'flex-1 h-1.5 rounded-full '+(n<=step?'bg-pal-royal dark:bg-pal-amethyst':'bg-pal-lilac/50')}/>)}</div>
    {step===0&&<div className="space-y-3"><p className="text-sm text-pal-muted dark:text-pal-lilac">Scegli il tema e, se vuoi, il tuo avatar.</p><div className="grid grid-cols-3 gap-1.5">{([['auto','Sistema'],['light','Chiaro'],['dark','Scuro']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={theme===id} onClick={()=>onTheme(id)} className={'min-h-12 px-1 rounded-xl border flex items-center justify-center gap-1 text-xs '+(theme===id?'border-pal-royal bg-pal-lilac/30 dark:border-pal-amethyst':'border-pal-lilac/50')}>{theme===id&&<Check className="w-4 h-4 shrink-0"/>}{label}</button>)}</div><MiaoAvatarPicker user={user}/></div>}
    {step===1&&<StarterFeedPicker onAdd={onAddFeeds} onContinue={()=>setStep(2)}/>}
    {step===2&&<div className="space-y-3"><p className="text-sm text-pal-muted dark:text-pal-lilac">Scegli cosa vedere in Oggi. Puoi cambiare tutto in seguito con l’icona dei cursori.</p><div className="grid grid-cols-3 gap-1.5">{([['essential','Essenziale'],['reader','Lettura'],['multimedia','Multimedia']] as const).map(([id,label])=><button key={id} type="button" aria-pressed={activeDashboardPreset(prefs)===id} onClick={()=>onPrefs(dashboardPreset(id))} className={`min-h-12 rounded-xl border text-xs font-medium ${activeDashboardPreset(prefs)===id?'border-pal-royal bg-pal-lilac/30 dark:border-pal-amethyst':'border-pal-lilac/50'}`}>{label}</button>)}</div><details className="rounded-xl border border-pal-lilac/50 p-3"><summary className="text-sm font-semibold cursor-pointer">Scegli e ordina i moduli</summary><DashboardModuleOrder prefs={prefs} onChange={onPrefs}/></details><p className="text-xs text-pal-muted dark:text-pal-lilac">Meteo e account sono configurabili in seguito.</p>{!diagnostic.decided&&<details className="rounded-xl border border-pal-lilac/50 p-2"><summary className="text-sm font-semibold cursor-pointer">Diagnostica facoltativa</summary><div className="space-y-2 pt-2 text-sm"><p className="text-xs text-pal-muted">Facoltativa, senza articoli o dati personali. <a href="/privacy.html" className="underline">Informativa privacy</a>.</p><label className="flex items-center gap-2 min-h-11"><input className="accent-pal-royal" type="checkbox" disabled={!nativeServices()||busy} checked={diagnostic.crashes} onChange={e=>setDiagnostic(d=>({...d,crashes:e.target.checked}))}/> Invia errori e arresti anomali</label><label className="flex items-center gap-2 min-h-11"><input className="accent-pal-royal" type="checkbox" disabled={busy} checked={diagnostic.weekly} onChange={e=>setDiagnostic(d=>({...d,weekly:e.target.checked}))}/> Invia diagnostica periodica</label><label className="flex items-center gap-2 min-h-11"><input className="accent-pal-royal" type="checkbox" disabled={!diagnostic.weekly||busy} checked={diagnostic.wifiOnly} onChange={e=>setDiagnostic(d=>({...d,wifiOnly:e.target.checked}))}/> Solo su Wi-Fi</label></div></details>}</div>}
    {error&&<p role="alert" className="text-sm text-red-600">Impossibile salvare il consenso. Le spunte sono conservate: riprova o salta la configurazione.</p>}{step!==1&&<button type="button" disabled={busy} onClick={()=>void next()} className={primary}>{busy?'Salvataggio…':step===2?'Fine configurazione':'Continua'} <ArrowRight className="w-4 h-4"/></button>}
    <div className="flex justify-between"><button type="button" onClick={()=>setStep(n=>Math.max(0,n-1))} disabled={step===0} className="min-h-11 px-2 text-sm disabled:opacity-30">Indietro</button><button type="button" onClick={close} className="min-h-11 px-2 text-sm">Salta configurazione</button></div>
  </Modal>;
}
