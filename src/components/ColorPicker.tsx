import {useEffect,useRef,useState} from 'react';
import {Check,X} from 'lucide-react';
import {useBackHandler} from '../lib/backNavigation';
import {normalizeHex} from '../lib/customPalettes';

export function hexToHsv(hex:string):[number,number,number]{
  const c=normalizeHex(hex)||'#000000';
  const [r,g,b]=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255);
  const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
  let h=0;
  if(d)h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;
  return [(h*60+360)%360,max?d/max*100:0,max*100];
}
export function hsvToHex(h:number,s:number,v:number):string{
  h=((h%360)+360)%360;
  const sat=s/100,val=v/100,c=val*sat,x=c*(1-Math.abs((h/60)%2-1)),m=val-c;
  const [r,g,b]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return '#'+[r,g,b].map(n=>Math.round((n+m)*255).toString(16).padStart(2,'0')).join('').toUpperCase();
}
const SWATCHES=['#7C3AED','#D4AEF6','#F29DB5','#6DB8F2','#59C7A0','#F8BF72','#F5F1FA','#201629'];
export function ColorPicker({label,initial,onClose,onApply}:{label:string;initial:string;onClose:()=>void;onApply:(hex:string)=>void}){
  const [[h,s,v],setHsv]=useState(()=>hexToHsv(initial));
  const [input,setInput]=useState(initial);
  const dialog=useRef<HTMLDialogElement>(null);
  useBackHandler(true,125,()=>{onClose();return true;});
  useEffect(()=>{const d=dialog.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close();};},[]);
  const hex=normalizeHex(input);
  const adjust=(index:number,value:number)=>{const next:[number,number,number]=[h,s,v];next[index]=value;setHsv(next);setInput(hsvToHex(...next));};
  const choose=(str:string)=>{setInput(str);const valid=normalizeHex(str);if(valid)setHsv(hexToHsv(valid));};
  const sliders=[{label:'Tonalità',value:h,max:359,gradient:'linear-gradient(90deg,red,yellow,lime,cyan,blue,magenta,red)'},{label:'Saturazione',value:s,max:100,gradient:'linear-gradient(90deg,'+hsvToHex(h,0,v)+','+hsvToHex(h,100,v)+')'},{label:'Luminosità',value:v,max:100,gradient:'linear-gradient(90deg,#000,'+hsvToHex(h,s,100)+')'}];
  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();onClose();}} className="fixed inset-0 m-auto w-[calc(100%-32px)] max-w-[390px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist p-4 shadow-xl backdrop:bg-black/55" aria-label="Seleziona colore">
    <div className="flex items-center justify-between gap-2"><h2 className="font-editorial text-xl font-bold">Seleziona colore</h2><button type="button" onClick={onClose} aria-label="Chiudi" className="w-11 h-11 grid place-items-center"><X size={20}/></button></div>
    <p className="text-sm text-pal-muted dark:text-pal-lilac mb-2">{label}</p>
    <div className="grid grid-cols-8 gap-1 my-2" aria-label="Colori suggeriti">{SWATCHES.map(c=><button type="button" key={c} title={c} aria-label={'Colore '+c} aria-pressed={hex===c} onClick={()=>choose(c)} className="w-full aspect-square rounded-full border border-black/10 dark:border-white/20 grid place-items-center" style={{background:c,color:c==='#201629'||c==='#7C3AED'?'white':'#201629'}}>{hex===c&&<Check size={16}/>}</button>)}</div>
    {sliders.map((r,i)=><label key={r.label} className="block my-3"><span className="flex justify-between text-xs font-medium mb-1">{r.label}<span>{Math.round(r.value)}{i===0?'°':'%'}</span></span><input aria-label={r.label} type="range" min={0} max={r.max} step={1} value={r.value} onChange={e=>adjust(i,Number(e.target.value))} className="feedmiao-color-range w-full cursor-pointer" style={{background:r.gradient}}/></label>)}
    <div className="flex gap-2 items-center"><span className="rounded-xl w-14 h-12 border border-pal-lilac dark:border-white/20" style={{background:hex||initial}}/><label className="text-xs flex-1">Codice HEX<input value={input} onChange={e=>choose(e.target.value)} aria-invalid={!hex} maxLength={7} spellCheck={false} className="block w-full min-h-10 rounded-xl border border-pal-lilac dark:border-white/20 bg-transparent px-3 font-mono text-sm"/></label></div>
    <div className="flex justify-end gap-2 mt-4"><button type="button" onClick={onClose} className="min-h-11 px-3 rounded-xl text-sm">Annulla</button><button type="button" disabled={!hex} onClick={()=>hex&&onApply(hex)} className="min-h-11 px-4 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm disabled:opacity-40">Imposta</button></div>
  </dialog>;
}
