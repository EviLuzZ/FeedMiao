import {useEffect,useRef,useState} from 'react';
import {Check, Copy, Download, Lock, Pencil, Plus, Shuffle, Trash2, Unlock, Upload} from 'lucide-react';
import {activePersonalPalette, contrastIssues, DEFAULT_COLORS, generatePalette, isPaletteReadable, loadPersonalPalettes, makePalette, mergePersonalPalettes, newPaletteId, normalizeColors, normalizeHex, PALETTE_ROLES, readableInk, sanitizePersonalPalette, seedPaletteFromSwatches, savePersonalPalettes, usePersonalPalettes, type PaletteMode, type PaletteRole, type PersonalPalette} from '../lib/customPalettes';
import {COLOR_PALETTE_OPTIONS, type ColorPalette} from '../types/feed';
import {saveExport} from '../lib/saveExport';
import {ColorPicker} from './ColorPicker';

const labels:Record<PaletteRole,string>={background:'Sfondo',surface:'Schede e superfici',text:'Testo',primary:'Colore principale',accent:'Colore secondario',soft:'Selezioni'};
const button='inline-flex items-center justify-center gap-1.5 rounded-xl border border-pal-lilac/60 dark:border-white/15 px-3 py-2 min-h-[44px] text-sm font-medium';
const primary=button+' bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg';

export function PersonalPaletteEditor({basePalette}:{basePalette:ColorPalette}){
  const store=usePersonalPalettes();
  const active=activePersonalPalette(store);
  const [draft,setDraft]=useState<PersonalPalette|null>(null);
  const [mode,setMode]=useState<PaletteMode>('light');
  const [locks,setLocks]=useState<Record<PaletteMode,PaletteRole[]>>({light:[],dark:[]});
  const [preview,setPreview]=useState('Feed');
  const [base,setBase]=useState<ColorPalette| 'new'>(basePalette);
  const [confirmDeleteId,setConfirmDeleteId]=useState<string|null>(null);
  const [colorRole,setColorRole]=useState<PaletteRole|null>(null);
  const [message,setMessage]=useState('');
  const file=useRef<HTMLInputElement>(null);
  useEffect(()=>{setBase(prev=>prev==='new'?'new':basePalette);},[basePalette]);
  const start=(p:PersonalPalette)=>{setDraft(p);setMode('light');setLocks({light:[],dark:[]});setConfirmDeleteId(null);setMessage('');};
  const create=()=>{
    const opt=COLOR_PALETTE_OPTIONS.find(p=>p.id===base);
    const seed=opt?seedPaletteFromSwatches(opt.swatches):undefined;
    start(makePalette('La mia palette',seed?.light,seed?.dark));
  };
  const persist=(next:typeof store,success:string)=>{const ok=savePersonalPalettes(next);setMessage(ok?success:'Impossibile salvare la palette. Controlla lo spazio disponibile.');return ok;};
  const activate=(p:PersonalPalette)=>{if(!isPaletteReadable(p)){start(p);setMessage('Correggi il contrasto prima di applicare la palette.');return;}persist({...loadPersonalPalettes(),activeId:p.id},'Palette applicata.');};
  const save=()=>{
    const p=sanitizePersonalPalette(draft);
    if(!p||!isPaletteReadable(p))return;
    const latest=loadPersonalPalettes();
    const palettes=latest.palettes.some(x=>x.id===p.id)?latest.palettes.map(x=>x.id===p.id?p:x):[...latest.palettes,p];
    if(persist({palettes,activeId:p.id},'Palette salvata e applicata.'))setDraft(null);
  };
  const remove=(p:PersonalPalette)=>{
    const latest=loadPersonalPalettes();persist({palettes:latest.palettes.filter(x=>x.id!==p.id),activeId:latest.activeId===p.id?null:latest.activeId},'Palette eliminata.');
    setConfirmDeleteId(null);
    if(draft?.id===p.id)setDraft(null);
  };
  const exportAll=async()=>{
    const json=JSON.stringify({format:'feedmiao-palettes-v1',...loadPersonalPalettes()},null,2);
    const res=await saveExport('feedmiao-palette.json',json,'application/json');setMessage(res.message);
  };
  const importFile=async(f:File|undefined)=>{
    if(!f)return;
    try{
      if(f.size>1024*1024)throw Error();
      const raw=JSON.parse(await f.text());
      const incoming=Array.isArray(raw?.palettes)?raw:{palettes:[raw],activeId:null};
      if(!incoming.palettes.length||incoming.palettes.some((p:unknown)=>!sanitizePersonalPalette(p)))throw Error();
      const next=mergePersonalPalettes(incoming);if(!next)throw Error();
      // Import does not change the currently selected theme.
      persist({...next,activeId:loadPersonalPalettes().activeId},'Palette importate.');
    }catch{setMessage('File palette non valido. Nessuna modifica applicata.');}
    finally{if(file.current)file.current.value='';}
  };
  const colors=draft?Object.fromEntries(PALETTE_ROLES.map(r=>[r,normalizeHex(draft[mode][r])||DEFAULT_COLORS[mode][r]])) as typeof DEFAULT_COLORS.light:DEFAULT_COLORS.light;
  const valid=draft&&normalizeColors(draft.light)&&normalizeColors(draft.dark)&&draft.name.trim()&&isPaletteReadable(draft);
  return <section className="space-y-3 rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/10 p-4" aria-labelledby="appearance-personal-palettes">
    <div className="flex items-center justify-between gap-2"><h2 id="appearance-personal-palettes" className="font-bold text-base">Le mie palette</h2><button className={primary} onClick={create}><Plus size={16}/> Crea</button></div>
    <p className="text-sm text-pal-muted dark:text-pal-lilac/80">Personalizza tutti e sei i colori, separatamente per il tema chiaro e scuro.</p>
    <label className="flex flex-wrap gap-2 items-center text-sm">Parti da<select className="flex-1 min-w-0 rounded-xl border border-pal-lilac dark:border-white/15 bg-pal-mist dark:bg-pal-dark-bg min-h-[44px] px-2" value={base} onChange={e=>setBase(e.target.value as ColorPalette|'new')}><option value="new">Nuova palette</option>{COLOR_PALETTE_OPTIONS.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {store.palettes.map(p=><div key={p.id} className="rounded-xl border border-pal-lilac/60 dark:border-white/10 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2"><span className="font-semibold break-words min-w-0">{p.name}</span>{active?.id===p.id&&<span className="flex gap-1 items-center text-xs"><Check size={14}/> Attiva</span>}</div>
      <div className="flex h-5 rounded-lg overflow-hidden border border-black/10">{PALETTE_ROLES.map(r=><span key={r} className="flex-1" style={{background:p.light[r]}}/>)}</div>
      <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={()=>activate(p)}>Usa</button><button type="button" className={button} onClick={()=>start({...p,light:{...p.light},dark:{...p.dark}})}><Pencil size={14}/> Modifica</button><button type="button" className={button} onClick={()=>start({...p,id:newPaletteId(),name:(p.name+' copia').slice(0,60),light:{...p.light},dark:{...p.dark}})}><Copy size={14}/> Duplica</button><button type="button" className={button} aria-label={'Elimina '+p.name} onClick={()=>setConfirmDeleteId(confirmDeleteId===p.id?null:p.id)}><Trash2 size={14}/></button></div>
      {confirmDeleteId===p.id&&<div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-pal-lilac/50 dark:border-white/10 text-sm"><span>Eliminare «{p.name}»?</span><div className="flex gap-2"><button type="button" className={button} onClick={()=>setConfirmDeleteId(null)}>Annulla</button><button type="button" className={primary} onClick={()=>remove(p)}>Elimina</button></div></div>}
    </div>)}
    <div className="flex gap-2 flex-wrap"><button className={button} onClick={()=>file.current?.click()}><Upload size={15}/> Importa</button><button className={button} disabled={!store.palettes.length} onClick={exportAll}><Download size={15}/> Esporta</button><input ref={file} type="file" accept=".json,application/json" hidden onChange={e=>void importFile(e.target.files?.[0])}/></div>
    {draft&&<div className="space-y-4 border-t border-pal-lilac/60 dark:border-white/10 pt-4">
      <label className="block text-sm font-medium">Nome<input value={draft.name} maxLength={60} onChange={e=>setDraft({...draft,name:e.target.value})} className="block w-full mt-1 rounded-xl p-2 border border-pal-lilac dark:border-white/15 bg-transparent"/></label>
      <div className="flex gap-2">{(['light','dark'] as const).map(m=><button key={m} className={mode===m?primary:button} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m==='light'?'Chiaro':'Scuro'}</button>)}<button className={button} onClick={()=>setDraft({...draft,[mode]:generatePalette(mode,colors,locks[mode])})}><Shuffle size={14}/> Genera</button></div>
      {PALETTE_ROLES.map(role=><div key={role} className="flex flex-wrap items-center gap-2"><label className="basis-full sm:basis-auto sm:flex-1 text-sm font-medium" htmlFor={'hex-'+role}>{labels[role]}</label><button type="button" aria-label={labels[role]+' selettore colore'} className="w-11 h-11 rounded-xl border border-pal-lilac dark:border-white/20" style={{background:colors[role]}} onClick={()=>setColorRole(role)}/><input id={'hex-'+role} value={draft[mode][role]} maxLength={7} spellCheck={false} aria-invalid={!normalizeHex(draft[mode][role])} className="w-[6.2rem] min-w-0 rounded-lg border border-pal-lilac dark:border-white/15 bg-transparent px-2 py-2 text-sm font-mono" onChange={e=>setDraft({...draft,[mode]:{...draft[mode],[role]:e.target.value}})}/><button className="min-w-[44px] min-h-[44px] flex items-center justify-center" aria-label={(locks[mode].includes(role)?'Sblocca ':'Blocca ')+labels[role]} aria-pressed={locks[mode].includes(role)} onClick={()=>setLocks({...locks,[mode]:locks[mode].includes(role)?locks[mode].filter(r=>r!==role):[...locks[mode],role]})}>{locks[mode].includes(role)?<Lock size={17}/>:<Unlock size={17}/>}</button></div>)}
      <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={draft.ribbon} onChange={e=>setDraft({...draft,ribbon:e.target.checked})}/> Usa i sei colori anche nella barra sfumata</label>
      <div className="flex gap-1 flex-wrap">{['Oggi','Feed','Seguiti','Widget'].map(p=><button key={p} className={preview===p?primary:button} onClick={()=>setPreview(p)}>{p}</button>)}</div>
      <div className="rounded-xl overflow-hidden border border-black/10" aria-label={'Anteprima '+preview} style={{background:colors.background,color:colors.text}}>
        <div className="h-1" style={{background:draft.ribbon?'linear-gradient(90deg,'+PALETTE_ROLES.map(r=>colors[r]).join(',')+')':'linear-gradient(90deg,#7B42F6,#C788F5,#EF79A6,#F79C5B,#F2CE5B,#5AD17A)'}}/>
        <div className="p-3 space-y-3">
          <div className="text-xl font-bold">{preview==='Widget'?'FeedMiao':preview}</div>
          {preview==='Oggi'&&<div className="text-xs">5 articoli in evidenza</div>}
          {preview==='Feed'&&<div className="flex gap-2 flex-wrap">{['Tutti','RSS','Telegram','YouTube'].map((l,i)=><span key={l} className="rounded-lg px-2 py-1 text-xs" style={{background:i===0?colors.soft:colors.surface}}>{l}</span>)}</div>}
          {preview==='Seguiti'&&<div className="flex gap-2 flex-wrap">{['RSS','Telegram','YouTube','Amazon'].map((l,i)=><span key={l} className="rounded-lg px-2 py-1 text-xs" style={{background:i===0?colors.soft:colors.surface}}>{l}</span>)}</div>}
          {(preview==='Widget'||preview==='Seguiti'?['FeedMiao','Notizie']:['Un articolo da leggere','Le ultime novità']).map((item,i)=><div key={item} className="p-3 rounded-xl space-y-1" style={{background:colors.surface}}>
            <div className="text-xs font-semibold" style={{color:colors.accent}}>{preview==='Seguiti'?'Fonte attiva':'FeedMiao · '+(i+1)*5+' min fa'}</div>
            <div className="font-semibold">{item}</div>
            {i===0&&<span className="inline-block px-3 py-1 rounded-lg text-xs" style={{background:colors.primary,color:readableInk(colors.primary)}}>{preview==='Seguiti'?'Gestisci':'Apri'}</span>}
          </div>)}
          {preview!=='Widget'&&<div className="flex justify-around text-[10px] gap-1">{['Oggi','Feed','Seguiti','Salvati','Avvisi'].map(l=><span key={l} className="px-1 py-1 rounded-md" style={{background:l===preview?colors.soft:'transparent'}}>{l}</span>)}</div>}
          {preview==='Widget'&&<div className="flex justify-around text-xs" style={{color:colors.primary}}><span>Aggiorna</span><span>Salvati</span><span>Apri app</span></div>}
        </div>
      </div>
      {(['light','dark'] as const).map(m=>{const c=normalizeColors(draft[m]);const issues=c?contrastIssues(c,m):['Inserisci sei codici HEX validi (#RRGGBB).'];return <div key={m} role="status" className="text-xs">{m==='light'?'Chiaro':'Scuro'}: {issues.length?issues.join(' · '):'Contrasto verificato'}</div>;})}
      <div className="flex gap-2"><button className={primary+' disabled:opacity-40'} disabled={!valid} onClick={save}>Salva e applica</button><button className={button} onClick={()=>setDraft(null)}>Annulla</button></div>
    </div>}
    {draft&&colorRole&&<ColorPicker label={labels[colorRole]} initial={colors[colorRole]} onClose={()=>setColorRole(null)} onApply={hex=>{setDraft({...draft,[mode]:{...draft[mode],[colorRole]:hex}});setColorRole(null);}}/>}
    {message&&<p role="status" className="text-sm">{message}</p>}
  </section>;
}
