import {CheckCircle2,Clock3,Loader2,CloudOff,AlertCircle,CircleHelp} from 'lucide-react';
import type {CloudIndicator} from '../lib/cloudSyncIndicators';
const visuals={
  synced:{Icon:CheckCircle2,label:'Sincronizzato',color:'text-emerald-600 dark:text-emerald-400'},
  syncing:{Icon:Loader2,label:'Sincronizzazione in corso',color:'text-pal-royal dark:text-pal-amethyst animate-spin motion-reduce:animate-none'},
  pending:{Icon:Clock3,label:'Modifiche in attesa di sincronizzazione',color:'text-amber-600 dark:text-amber-400'},
  paused:{Icon:CloudOff,label:'Non sincronizzato: sincronizzazione in pausa',color:'text-pal-muted dark:text-pal-lilac'},
  error:{Icon:AlertCircle,label:'Sincronizzazione non verificata: errore',color:'text-rose-600 dark:text-rose-400'},
  unverified:{Icon:CircleHelp,label:'Non ancora verificato',color:'text-pal-muted dark:text-pal-lilac'},
};
export function CloudIndicatorIcon({state}:{state:CloudIndicator}){
 const {Icon,label,color}=visuals[state];
 return <span role="img" aria-label={label} title={label} className="inline-flex shrink-0 items-center"><Icon aria-hidden="true" size={20} className={color}/></span>;
}
