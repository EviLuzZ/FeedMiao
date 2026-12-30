import {useState} from 'react';
import {Bell,BellOff,Pencil,Plus,Tag,Trash2,X} from 'lucide-react';
import {useBackHandler} from '../lib/backNavigation';
import {normalizeTagLabel,requestNotificationPermission,type NotificationSettings} from '../lib/notifications';
import type {TelegramChannel} from '../lib/telegram';

interface Props{
 settings:NotificationSettings;channels:TelegramChannel[];
 onSettings:(next:NotificationSettings)=>void;
 onChannel:(id:string,patch:Partial<TelegramChannel>)=>void;
 onClose:()=>void;initialTelegram?:boolean;
}
export function TagControlDialog({settings,channels,onSettings,onChannel,onClose,initialTelegram}:Props){
 const [scope,setScope]=useState(initialTelegram?'telegram':'all');
 const [draft,setDraft]=useState(''),[editing,setEditing]=useState<string|null>(null),[notice,setNotice]=useState('');
 useBackHandler(true,125,()=>{onClose();return true;});
 const channel=channels.find(c=>c.id===scope);
 const tags=scope==='all'?settings.tags:scope==='telegram'?settings.telegramGlobalTags:channel?.tags??[];
 const limit=channel?20:30;
 const update=(next:string[])=>{
  if(channel)onChannel(channel.id,{tags:next});
  else if(scope==='telegram')onSettings({...settings,telegramGlobalTags:next});
  else onSettings({...settings,tags:next});
 };
 const save=()=>{
   const clean=normalizeTagLabel(draft);if(!clean)return;
   const lower=clean.toLowerCase();
   if(!editing&&tags.length>=limit){setNotice(`Limite di ${limit} tag.`);return;}
   const next=tags.filter(t=>t!==editing);
   if(!next.some(t=>t.toLowerCase()===lower))next.push(clean);
   update(next);setDraft('');setEditing(null);setNotice('');
 };
 const muted=settings.telegramSilentTags??[];
 const toggle=(tag:string)=>{
   const key=tag.toLowerCase();
   if(!muted.includes(key)&&muted.length>=100){setNotice("Limite di 100 tag silenziati.");return;}
   setNotice("");
   const next=muted.includes(key)?muted.filter(t=>t!==key):[...muted,key];
   onSettings({...settings,telegramSilentTags:next});
 };
 return <div className="fixed inset-0 z-[83] bg-black/45 flex items-center justify-center p-4" data-no-pull-refresh><section role="dialog" aria-modal="true" aria-label="Centro tag e notifiche" className="w-full max-w-[440px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card p-5 space-y-4">
  <header className="flex items-center gap-2"><Tag className="w-5 h-5 text-pal-royal dark:text-pal-amethyst"/><h2 className="text-xl font-editorial font-bold flex-1">Tag e notifiche</h2><button type="button" aria-label="Chiudi" onClick={onClose} className="w-11 h-11 flex items-center justify-center"><X/></button></header>
  <label className="block text-xs font-medium">Ambito<select value={scope} onChange={e=>{setScope(e.target.value);setEditing(null);setDraft('');setNotice('');}} className="block w-full min-h-12 mt-1 rounded-xl border border-pal-lilac/60 bg-pal-mist dark:bg-pal-dark-bg px-3 text-sm"><option value="all">Tutte le fonti</option><option value="telegram">Tutti i canali Telegram</option>{channels.map(c=><option key={c.id} value={c.id}>{c.name}{!c.enabled?' (in pausa)':''}</option>)}</select></label>
  <form className="flex gap-2" onSubmit={e=>{e.preventDefault();save();}}><input aria-label="Parola chiave" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Es. Samsung Galaxy" maxLength={36} className="min-w-0 flex-1 rounded-xl border border-pal-lilac/60 bg-transparent px-3 min-h-12 text-sm"/><button type="submit" className="min-h-12 px-3 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm flex gap-1 items-center"><Plus className="w-4 h-4"/>{editing?'Salva':'Aggiungi'}</button></form>
  {notice&&<p role="status" className="text-xs">{notice}</p>}
  {editing&&<button type="button" onClick={()=>{setEditing(null);setDraft('');}} className="min-h-11 text-xs">Annulla modifica</button>}
  <div className="divide-y divide-pal-lilac/40">{tags.map(tag=><div key={tag} className="flex items-center gap-1"><span className="flex-1 min-w-0 break-words text-sm font-medium">{tag}</span>{scope!=='all'&&<button type="button" onClick={()=>toggle(tag)} aria-label={muted.includes(tag.toLowerCase())?`Riattiva avvisi Telegram per ${tag}`:`Silenzia avvisi Telegram per ${tag}`} aria-pressed={!muted.includes(tag.toLowerCase())} className="w-11 h-11 flex items-center justify-center text-pal-royal dark:text-pal-amethyst">{muted.includes(tag.toLowerCase())?<BellOff className="w-4 h-4"/>:<Bell className="w-4 h-4"/>}</button>}<button type="button" onClick={()=>{setEditing(tag);setDraft(tag);}} aria-label={`Modifica ${tag}`} className="w-10 h-11 flex items-center justify-center"><Pencil className="w-4 h-4"/></button><button type="button" onClick={()=>update(tags.filter(t=>t!==tag))} aria-label={`Elimina ${tag}`} className="w-10 h-11 flex items-center justify-center"><Trash2 className="w-4 h-4"/></button></div>)}</div>
  {!tags.length&&<p className="text-sm text-pal-muted">Nessun tag in questo ambito.</p>}
  <div className="rounded-xl border border-pal-lilac/50 p-3 space-y-2 text-sm"><label className="flex gap-2 items-center min-h-11"><input className="accent-pal-royal" type="checkbox" checked={scope==='all'?settings.enabled:settings.telegramPushEnabled} onChange={e=>{onSettings(scope==='all'?{...settings,enabled:e.target.checked}:{...settings,telegramPushEnabled:e.target.checked});if(e.target.checked)void requestNotificationPermission();}}/> {scope==='all'?'Notifiche per tutte le fonti':'Notifiche Telegram'}</label><label className="flex gap-2 items-center min-h-11"><input className="accent-pal-royal" type="checkbox" checked={settings.backgroundEnabled!==false} onChange={e=>onSettings({...settings,backgroundEnabled:e.target.checked})}/> Controlli in background</label><label className="flex gap-2 items-center min-h-11"><input className="accent-pal-royal" type="checkbox" checked={settings.quietHoursEnabled===true} onChange={e=>onSettings({...settings,quietHoursEnabled:e.target.checked})}/> Orario silenzioso</label>{settings.quietHoursEnabled&&<div className="flex gap-2"><label className="flex-1 text-xs">Dalle<input type="time" value={settings.quietHoursStart??'22:30'} onChange={e=>onSettings({...settings,quietHoursStart:e.target.value})} className="w-full bg-transparent border rounded-lg min-h-10"/></label><label className="flex-1 text-xs">Alle<input type="time" value={settings.quietHoursEnd??'07:30'} onChange={e=>onSettings({...settings,quietHoursEnd:e.target.value})} className="w-full bg-transparent border rounded-lg min-h-10"/></label></div>}<p className="text-xs text-pal-muted dark:text-pal-lilac">Le campanelle silenziano la parola chiave su Telegram, su questo dispositivo. Il tag resta nei risultati. Android decide quando eseguire i controlli in background.</p></div>
  <button type="button" onClick={onClose} className="w-full min-h-12 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold">Fine</button>
 </section></div>;
}
