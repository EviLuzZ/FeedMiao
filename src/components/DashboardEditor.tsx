import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronDown, GripVertical, Plus, RotateCcw, X } from 'lucide-react';
import {
  DASHBOARD_LIMITS, DASHBOARD_SECTION_META, DASHBOARD_SIZES, DASHBOARD_SIZE_LABELS, PLATFORM_LABELS,
  dashboardPreset, activeDashboardPreset, moveDashboardSectionTo, moveVisibleDashboardSection, moveDashboardPlatform, setDashboardModuleVisibility,
  type DashboardListId, type DashboardPreferences, type DashboardPreset, type DashboardSectionId, type DashboardSize,
} from '../lib/dashboardPrefs';

const CARD='bg-white dark:bg-pal-dark-card border border-black/[0.06] dark:border-white/[0.08]';
const ACTION='w-9 h-10 shrink-0 rounded-lg flex items-center justify-center text-pal-muted dark:text-pal-lilac disabled:opacity-25';
const PRESETS: {id:DashboardPreset;label:string}[]=[{id:'essential',label:'Essenziale'},{id:'reader',label:'Lettore'},{id:'multimedia',label:'Multimediale'}];
type Drag = {id:DashboardSectionId; pointerId:number; x:number; y:number; startX:number; startY:number; started:boolean; target:DashboardSectionId|null; frame:number};

export function DashboardEditor({prefs,onChange,onDone}:{prefs:DashboardPreferences;onChange:(next:DashboardPreferences)=>void;onDone:()=>void}) {
  const activePreset=activeDashboardPreset(prefs);
  const visible=prefs.sectionOrder.filter(id=>prefs.visibleSections[id]);
  const hidden=prefs.sectionOrder.filter(id=>!prefs.visibleSections[id]);
  const grid=useRef<HTMLDivElement>(null);
  const drag=useRef<Drag|null>(null);
  const [preview,setPreview]=useState<{id:DashboardSectionId;target:DashboardSectionId|null;x:number;y:number}|null>(null);
  const [preset,setPreset]=useState<DashboardPreset|null>(null);
  const [announcement,setAnnouncement]=useState('');
  const [sourceControls,setSourceControls]=useState(false);
  useEffect(()=>()=>{if(drag.current)cancelAnimationFrame(drag.current.frame);drag.current=null;},[]);

  const updateTarget=(d:Drag)=>{
    const node=document.elementFromPoint(d.x,d.y)?.closest<HTMLElement>('[data-dashboard-module]');
    const id=node?.dataset.dashboardModule as DashboardSectionId|undefined;
    d.target=node&&grid.current?.contains(node)&&id&&id!==d.id?id:null;
    setPreview({id:d.id,target:d.target,x:d.x,y:d.y});
  };
  const scrollTick=()=>{
    const d=drag.current;
    if(!d?.started)return;
    const edge=88;
    const top=d.y<edge? -Math.ceil((edge-d.y)/5):0;
    const bottom=d.y>window.innerHeight-edge?Math.ceil((d.y-(window.innerHeight-edge))/5):0;
    if(top||bottom){window.scrollBy(0,top||bottom);updateTarget(d);}
    d.frame=requestAnimationFrame(scrollTick);
  };
  const start=(event:PointerEvent<HTMLButtonElement>,id:DashboardSectionId)=>{
    if(!event.isPrimary||event.button!==0||drag.current||!grid.current)return;
    event.preventDefault();
    grid.current.setPointerCapture(event.pointerId);
    drag.current={id,pointerId:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,started:false,target:null,frame:0};
  };
  const move=(event:PointerEvent<HTMLDivElement>)=>{
    const d=drag.current;
    if(!d||event.pointerId!==d.pointerId)return;
    d.x=event.clientX;d.y=event.clientY;
    if(!d.started){
      if(Math.hypot(d.x-d.startX,d.y-d.startY)<6)return;
      d.started=true;d.frame=requestAnimationFrame(scrollTick);
    }
    updateTarget(d);
  };
  const finish=(event:PointerEvent<HTMLDivElement>,commit:boolean)=>{
    const d=drag.current;
    if(!d||event.pointerId!==d.pointerId)return;
    cancelAnimationFrame(d.frame);drag.current=null;setPreview(null);
    if(grid.current?.hasPointerCapture(d.pointerId))grid.current.releasePointerCapture(d.pointerId);
    if(commit&&d.started&&d.target){
      const next=moveDashboardSectionTo(prefs,d.id,d.target);
      onChange(next);
      setAnnouncement(`${DASHBOARD_SECTION_META[d.id].label} spostato alla posizione ${next.sectionOrder.filter(id=>next.visibleSections[id]).indexOf(d.id)+1}.`);
    }
  };
  const changePosition=(id:DashboardSectionId,dir:-1|1)=>{
    const next=moveVisibleDashboardSection(prefs,id,dir);
    onChange(next);
    setAnnouncement(`${DASHBOARD_SECTION_META[id].label} alla posizione ${next.sectionOrder.filter(key=>next.visibleSections[key]).indexOf(id)+1}.`);
  };

  return <section aria-label="Personalizza Oggi" className="space-y-4 pb-4">
    <header className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onDone} className="min-h-[44px] flex items-center gap-2 text-sm font-medium"><ArrowLeft className="w-5 h-5"/> Oggi</button>
        <button type="button" onClick={onDone} className="min-h-[44px] px-4 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold flex items-center gap-2"><Check className="w-4 h-4"/> Fine</button>
      </div>
      <h1 className="font-editorial text-[30px] font-bold tracking-tight">Personalizza Oggi</h1>
      <p className="text-sm text-pal-muted dark:text-pal-lilac">Trascina dalla maniglia o usa le frecce. Le modifiche vengono salvate automaticamente.</p>
    </header>
    <div role="status" className="sr-only">{announcement}</div>
    <h2 className="font-semibold text-sm px-1">I tuoi moduli</h2>
    <div ref={grid} className="grid grid-cols-2 gap-3 items-start" onPointerMove={move} onPointerUp={e=>finish(e,true)} onPointerCancel={e=>finish(e,false)} onLostPointerCapture={e=>finish(e,false)}>
      {visible.map((id,index)=>{
        const meta=DASHBOARD_SECTION_META[id], size=prefs.sizes[id];
        const listId=id as DashboardListId;
        const limits=DASHBOARD_LIMITS[listId];
        return <div key={id} data-dashboard-module={id} className={`min-w-0 rounded-2xl p-3 space-y-2 ${size==='half'?'col-span-1':'col-span-2'} ${CARD} ${preview?.id===id?'opacity-45':''} ${preview?.target===id?'ring-2 ring-pal-royal dark:ring-pal-amethyst':''}`}>
          <div className="flex items-center gap-1">
            <button type="button" onPointerDown={e=>start(e,id)} className="touch-none select-none cursor-grab active:cursor-grabbing w-8 h-11 flex items-center justify-center shrink-0 text-pal-muted dark:text-pal-lilac" aria-label={`Trascina ${meta.label}. In alternativa usa le frecce.`}><GripVertical className="w-5 h-5"/></button>
            <h3 className="flex-1 min-w-0 text-sm font-semibold break-words">{meta.label}</h3>
            <button type="button" className="w-9 h-10 shrink-0 flex items-center justify-center text-pal-muted dark:text-pal-lilac" onClick={()=>onChange(setDashboardModuleVisibility(prefs,id,false))} aria-label={`Nascondi ${meta.label}`}><X className="w-4 h-4"/></button>
          </div>
          {size!=='half'&&<p className="text-xs text-pal-muted dark:text-pal-lilac/85">{meta.description}</p>}
          <div className="flex flex-wrap items-center gap-1">
            <label className="sr-only" htmlFor={`size-${id}`}>Dimensione {meta.label}</label>
            <select id={`size-${id}`} value={size} onChange={e=>onChange({...prefs,sizes:{...prefs.sizes,[id]:e.target.value as DashboardSize}})} className="min-w-0 max-w-full flex-1 text-xs min-h-[40px] rounded-lg bg-pal-lilac/20 dark:bg-white/[0.06] px-2">
              {DASHBOARD_SIZES[id].map(s=><option key={s} value={s}>{DASHBOARD_SIZE_LABELS[s]}</option>)}
            </select>
            <button type="button" className={ACTION} disabled={index===0} onClick={()=>changePosition(id,-1)} aria-label={`Sposta ${meta.label} in alto`}><ArrowUp className="w-4 h-4"/></button>
            <button type="button" className={ACTION} disabled={index===visible.length-1} onClick={()=>changePosition(id,1)} aria-label={`Sposta ${meta.label} in basso`}><ArrowDown className="w-4 h-4"/></button>
          </div>
          {limits&&<label className="flex flex-wrap items-center justify-between gap-1 text-xs text-pal-muted dark:text-pal-lilac">Elementi<select aria-label={`Numero di elementi: ${meta.label}`} className="min-h-[40px] rounded-lg px-2 bg-pal-lilac/20 dark:bg-white/[0.06]" value={prefs.limits[listId]} onChange={e=>onChange({...prefs,limits:{...prefs.limits,[listId]:Number(e.target.value)}})}>{limits.map(n=><option key={n}>{n}</option>)}</select></label>}
          {id==='sources'&&<><button type="button" onClick={()=>setSourceControls(v=>!v)} aria-expanded={sourceControls} className="min-h-[44px] flex items-center justify-between text-xs w-full text-pal-royal dark:text-pal-amethyst">Configura fonti <ChevronDown className="w-4 h-4"/></button>{sourceControls&&<div className="divide-y divide-black/5 dark:divide-white/10">
            {prefs.platformOrder.map((platform,i)=><div key={platform} className="flex items-center gap-1"><label className="flex-1 min-w-0 flex items-center gap-2 text-sm min-h-[44px]"><input type="checkbox" className="accent-pal-royal w-4 h-4" checked={prefs.visiblePlatforms[platform]} onChange={e=>onChange({...prefs,visiblePlatforms:{...prefs.visiblePlatforms,[platform]:e.target.checked}})}/>{PLATFORM_LABELS[platform]}</label><button type="button" className={ACTION} disabled={!i} aria-label={`Sposta ${PLATFORM_LABELS[platform]} in alto`} onClick={()=>onChange(moveDashboardPlatform(prefs,platform,-1))}><ArrowUp className="w-4 h-4"/></button><button type="button" className={ACTION} disabled={i===prefs.platformOrder.length-1} aria-label={`Sposta ${PLATFORM_LABELS[platform]} in basso`} onClick={()=>onChange(moveDashboardPlatform(prefs,platform,1))}><ArrowDown className="w-4 h-4"/></button></div>)}
          </div>}</>}
        </div>;
      })}
      {!visible.length&&<p className={`col-span-2 rounded-2xl p-4 text-sm text-pal-muted dark:text-pal-lilac ${CARD}`}>Aggiungi i moduli che preferisci.</p>}
    </div>
    {preview&&<div aria-hidden="true" className="fixed z-[100] pointer-events-none rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg px-3 py-2 text-xs font-semibold shadow-lg max-w-[190px]" style={{left:Math.max(4,Math.min(preview.x+10,window.innerWidth-194)),top:Math.max(4,preview.y-42)}}>{DASHBOARD_SECTION_META[preview.id].label}</div>}
    {hidden.length>0&&<div className="space-y-2"><h2 className="font-semibold text-sm px-1">Aggiungi moduli</h2><div className={`rounded-2xl divide-y divide-black/5 dark:divide-white/10 ${CARD}`}>{hidden.map(id=><button type="button" key={id} className="w-full min-h-[60px] p-3 flex items-center text-left gap-3" onClick={()=>onChange(setDashboardModuleVisibility(prefs,id,true))}><span className="min-w-0 flex-1"><span className="block font-semibold text-sm">{DASHBOARD_SECTION_META[id].label}</span><span className="block text-xs text-pal-muted dark:text-pal-lilac/85">{DASHBOARD_SECTION_META[id].description}</span></span><Plus className="w-5 h-5 shrink-0 text-pal-royal dark:text-pal-amethyst"/></button>)}</div></div>}
    <div className="space-y-2"><h2 className="font-semibold text-sm px-1">Layout pronti</h2>{!activePreset&&<p className="text-xs text-pal-muted dark:text-pal-lilac">Layout attivo: Personalizzato</p>}<div className="flex flex-wrap gap-2">{PRESETS.map(p=><button key={p.id} type="button" aria-pressed={activePreset===p.id} className={`rounded-xl min-h-[44px] px-3 text-sm flex items-center gap-1 ${CARD} ${activePreset===p.id?"ring-2 ring-pal-royal dark:ring-pal-amethyst":""}`} onClick={()=>setPreset(p.id)}>{p.label}{activePreset===p.id&&<Check className="w-4 h-4 text-pal-royal dark:text-pal-amethyst"/>}</button>)}</div>
      <button type="button" onClick={()=>setPreset('essential')} className="min-h-[44px] flex items-center gap-2 text-xs text-pal-muted dark:text-pal-lilac"><RotateCcw className="w-4 h-4"/> Ripristina layout predefinito</button>
      {preset&&<div className={`rounded-xl p-3 space-y-2 ${CARD}`}><p className="text-sm">Applicare il layout {PRESETS.find(p=>p.id===preset)?.label}? Sostituisce solo la disposizione e le preferenze dei moduli.</p><div className="flex gap-2"><button type="button" className="min-h-[44px] flex-1 rounded-xl bg-pal-lilac/30 dark:bg-white/10" onClick={()=>setPreset(null)}>Annulla</button><button type="button" className="min-h-[44px] flex-1 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg" onClick={()=>{onChange(dashboardPreset(preset));setPreset(null);}}>Applica</button></div></div>}
    </div>
    <button type="button" onClick={onDone} className="w-full min-h-[44px] rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm">Fine</button>
  </section>;
}
