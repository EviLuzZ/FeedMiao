import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {GripVertical} from 'lucide-react';
import {DASHBOARD_SECTION_META,moveVisibleDashboardSection,moveDashboardSectionTo,setDashboardModuleVisibility,type DashboardPreferences,type DashboardSectionId} from '../lib/dashboardPrefs';

export function DashboardModuleOrder({prefs,onChange}:{prefs:DashboardPreferences;onChange:(next:DashboardPreferences)=>void}){
 const grid=useRef<HTMLDivElement>(null);
 const drag=useRef<{id:DashboardSectionId;pointerId:number;target:DashboardSectionId|null;start:number;y:number;started:boolean;raf:number}|null>(null);
 const [preview,setPreview]=useState<{id:DashboardSectionId;target:DashboardSectionId|null}|null>(null);
 const [announcement,setAnnouncement]=useState('');
 const visible=prefs.sectionOrder.filter(id=>prefs.visibleSections[id]);
 const hidden=prefs.sectionOrder.filter(id=>!prefs.visibleSections[id]);
 useEffect(()=>()=>{if(drag.current)cancelAnimationFrame(drag.current.raf);drag.current=null;},[]);
 const hit=(x:number,y:number)=>{
  const d=drag.current,node=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-setup-module]');
  if(!d)return;
  const id=node?.dataset.setupModule as DashboardSectionId|undefined;
  d.target=node&&grid.current?.contains(node)&&id&&id!==d.id&&prefs.visibleSections[id]?id:null;
  setPreview({id:d.id,target:d.target});
 };
 const start=(e:PointerEvent<HTMLButtonElement>,id:DashboardSectionId)=>{
  if(!grid.current||!e.isPrimary||e.button!==0||drag.current)return;
  e.preventDefault();grid.current.setPointerCapture(e.pointerId);
  drag.current={id,pointerId:e.pointerId,target:null,start:e.clientY,y:e.clientY,started:false,raf:0};
 };
 const move=(e:PointerEvent<HTMLDivElement>)=>{
  const d=drag.current;if(!d||d.pointerId!==e.pointerId)return;d.y=e.clientY;
  if(!d.started){if(Math.abs(d.y-d.start)<5)return;d.started=true;try{navigator.vibrate?.(10);}catch{/* optional */}}
  hit(e.clientX,e.clientY);
  const parent=grid.current?.closest<HTMLElement>('[role="dialog"]');
  if(parent&&!d.raf){
    const tick=()=>{const active=drag.current;if(!active?.started)return;const rect=parent.getBoundingClientRect();const dy=active.y<rect.top+55?-8:active.y>rect.bottom-55?8:0;if(dy){parent.scrollTop+=dy;hit(e.clientX,active.y);}active.raf=requestAnimationFrame(tick);};d.raf=requestAnimationFrame(tick);
  }
 };
 const finish=(e:PointerEvent<HTMLDivElement>,commit:boolean)=>{
  const d=drag.current;if(!d||e.pointerId!==d.pointerId)return;
  cancelAnimationFrame(d.raf);drag.current=null;setPreview(null);
  if(grid.current?.hasPointerCapture(d.pointerId))grid.current.releasePointerCapture(d.pointerId);
  if(commit&&d.started&&d.target){onChange(moveDashboardSectionTo(prefs,d.id,d.target));setAnnouncement(`${DASHBOARD_SECTION_META[d.id].label} spostato.`);}
 };
 return <div ref={grid} className="space-y-1" onPointerMove={move} onPointerUp={e=>finish(e,true)} onPointerCancel={e=>finish(e,false)} onLostPointerCapture={e=>finish(e,false)}>
   <p className="text-xs text-pal-muted dark:text-pal-lilac">Trascina dalla maniglia per cambiare l’ordine.</p><span role="status" className="sr-only">{announcement}</span>
   {[...visible,...hidden].map(id=><div key={id} data-setup-module={id} className={`flex items-center gap-1 rounded-lg transition-colors ${preview?.id===id?'opacity-45':''} ${preview?.target===id?'bg-pal-lilac/50 dark:bg-pal-amethyst/20':''}`}><label className="flex flex-1 items-center gap-2 min-h-11 text-xs"><input className="accent-pal-royal" type="checkbox" checked={prefs.visibleSections[id]} onChange={e=>onChange(setDashboardModuleVisibility(prefs,id,e.target.checked))}/>{DASHBOARD_SECTION_META[id].label}</label>{prefs.visibleSections[id]&&<button type="button" aria-label={`Trascina ${DASHBOARD_SECTION_META[id].label}; usa anche le frecce della tastiera`} onPointerDown={e=>start(e,id)} onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();onChange(moveVisibleDashboardSection(prefs,id,e.key==='ArrowUp'?-1:1));}}} className="touch-none select-none w-11 h-11 flex items-center justify-center cursor-grab active:cursor-grabbing"><GripVertical className="w-5 h-5"/></button>}</div>)}
 </div>;
}
