import {useEffect,useState} from 'react';
export type PaletteMode='light'|'dark';
export const PALETTE_ROLES=['background','surface','text','primary','accent','soft'] as const;
export type PaletteRole=typeof PALETTE_ROLES[number];
export type PaletteColors=Record<PaletteRole,string>;
export interface PersonalPalette {id:string;name:string;light:PaletteColors;dark:PaletteColors;ribbon:boolean}
export interface PersonalPaletteStore {palettes:PersonalPalette[];activeId:string|null}
export const PERSONAL_PALETTE_KEY='feedmiao_personal_palettes_v1';
export const DEFAULT_COLORS:Record<PaletteMode,PaletteColors>={
  light:{background:'#F6F5F9',surface:'#FFFFFF',text:'#15101F',primary:'#4B1F96',accent:'#6940B9',soft:'#E5DCF4'},
  dark:{background:'#120D18',surface:'#1F1926',text:'#F6F5F9',primary:'#D2B2F8',accent:'#C4A0F1',soft:'#392550'},
};
const listeners=new Set<()=>void>();
let volatileStore:PersonalPaletteStore|undefined;
export function normalizeHex(value:unknown):string|null {
  return typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value.trim())?value.trim().toUpperCase():null;
}
export function normalizeColors(raw:unknown):PaletteColors|null {
  if(!raw||typeof raw!=='object')return null;
  const obj=raw as Record<string,unknown>,result={} as PaletteColors;
  for(const key of PALETTE_ROLES){const c=normalizeHex(obj[key]);if(!c)return null;result[key]=c;}
  return result;
}
export function sanitizePersonalPalette(raw:unknown):PersonalPalette|null {
  if(!raw||typeof raw!=='object')return null;
  const v=raw as Record<string,unknown>;
  const light=normalizeColors(v.light),dark=normalizeColors(v.dark);
  const name=typeof v.name==='string'?v.name.trim().slice(0,60):'';
  if(!light||!dark||!name||typeof v.id!=='string'||!/^p-[a-zA-Z0-9-]{1,80}$/.test(v.id))return null;
  return {id:v.id,name,light,dark,ribbon:v.ribbon===true};
}
export function luminance(hex:string):number {
  const clean=normalizeHex(hex);if(!clean)return 0;
  const v=[1,3,5].map(i=>parseInt(clean.slice(i,i+2),16)/255).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);
  return v[0]*0.2126+v[1]*0.7152+v[2]*0.0722;
}
export function contrast(a:string,b:string):number {
  const l1=luminance(a),l2=luminance(b);return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
}
export function readableInk(bg:string):string {return contrast(bg,'#FFFFFF')>=contrast(bg,'#000000')?'#FFFFFF':'#000000';}
export function contrastIssues(c:PaletteColors,mode:PaletteMode):string[] {
  const issues:string[]=[];
  if(contrast(c.text,c.background)<4.5||contrast(c.text,c.surface)<4.5||contrast(c.text,c.soft)<4.5)issues.push('Testo su sfondo, schede o selezione');
  if(contrast(c.primary,c.background)<4.5||contrast(c.primary,c.surface)<4.5)issues.push('Colore principale su sfondo o schede');
  if(contrast(c.accent,c.background)<4.5||contrast(c.accent,c.surface)<4.5)issues.push('Colore secondario su sfondo o schede');
  if(mode==='dark'&&[c.text,c.primary,c.accent].some(v=>contrast(v,'#000000')<4.5||contrast(v,'#0B0B0E')<4.5))issues.push('Leggibilità con modalità AMOLED');
  if(mode==='dark'?luminance(c.background)>0.18:luminance(c.background)<0.18)issues.push('Luminosità dello sfondo incompatibile con il tema');
  return issues;
}
export function isPaletteReadable(p:PersonalPalette):boolean{return !contrastIssues(p.light,'light').length&&!contrastIssues(p.dark,'dark').length;}
export function sanitizePaletteStore(raw:unknown):PersonalPaletteStore {
  const v=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
  const seen=new Set<string>(),palettes:PersonalPalette[]=[];
  if(Array.isArray(v.palettes))for(const item of v.palettes){const p=sanitizePersonalPalette(item);if(p&&!seen.has(p.id)){seen.add(p.id);palettes.push(p);}}
  const activeId=palettes.some(p=>p.id===v.activeId&&isPaletteReadable(p))?v.activeId as string:null;
  return {palettes,activeId};
}
export function loadPersonalPalettes():PersonalPaletteStore {
  if(typeof window==='undefined')return {palettes:[],activeId:null};
  try{return sanitizePaletteStore(JSON.parse(window.localStorage.getItem(PERSONAL_PALETTE_KEY)||'null'));}catch{return volatileStore||{palettes:[],activeId:null};}
}
export function savePersonalPalettes(value:PersonalPaletteStore):boolean {
  const clean=sanitizePaletteStore(value);
  try{window.localStorage.setItem(PERSONAL_PALETTE_KEY,JSON.stringify(clean));}catch{return false;}
  volatileStore=clean;
  for(const listener of listeners)listener();
  return true;
}
export function usePersonalPalettes():PersonalPaletteStore{
  const [value,setValue]=useState(loadPersonalPalettes);
  useEffect(()=>{const sync=()=>setValue(loadPersonalPalettes());const onStorage=(e:StorageEvent)=>{if(e.key===PERSONAL_PALETTE_KEY||e.key===null)sync();};listeners.add(sync);window.addEventListener('storage',onStorage);sync();return()=>{listeners.delete(sync);window.removeEventListener('storage',onStorage);};},[]);
  return value;
}
export function newPaletteId():string {
  const id=typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  return 'p-'+id;
}
export function makePalette(name='La mia palette',light?:PaletteColors,dark?:PaletteColors):PersonalPalette{
  return {id:newPaletteId(),name,light:{...(light||DEFAULT_COLORS.light)},dark:{...(dark||DEFAULT_COLORS.dark)},ribbon:false};
}
export function activePersonalPalette(value:PersonalPaletteStore):PersonalPalette|undefined{return value.palettes.find(p=>p.id===value.activeId);}
export function mergePersonalPalettes(incoming:unknown,local:PersonalPaletteStore=loadPersonalPalettes()):PersonalPaletteStore|null{
  if(!incoming||typeof incoming!=='object'||!Array.isArray((incoming as Record<string,unknown>).palettes))return null;
  const parsed=sanitizePaletteStore(incoming);
  if(!parsed.palettes.length)return null;
  const merged=[...local.palettes];let selected=local.activeId;
  for(const p of parsed.palettes){
    const same=merged.find(x=>x.id===p.id);
    let id=p.id;
    if(same&&JSON.stringify(same)!==JSON.stringify(p)){id=newPaletteId();merged.push({...p,id});}
    else if(!same)merged.push(p);
    if(p.id===parsed.activeId)selected=id;
  }
  return sanitizePaletteStore({palettes:merged,activeId:selected});
}
function hsl(h:number,s:number,l:number):string{
  const a=s*Math.min(l,1-l),f=(n:number)=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};
  return ('#'+f(0)+f(8)+f(4)).toUpperCase();
}
export function generatePalette(mode:PaletteMode,colors:PaletteColors,locked:readonly PaletteRole[],hue=Math.random()*360):PaletteColors{
  const h=((hue%360)+360)%360, dark=mode==='dark';
  const next:PaletteColors=dark?{background:hsl(h,.18,.08),surface:hsl(h,.2,.13),text:'#F8F7FA',primary:hsl(h,.65,.78),accent:hsl((h+35)%360,.7,.76),soft:hsl(h,.3,.22)}:{background:hsl(h,.25,.96),surface:'#FFFFFF',text:hsl(h,.22,.11),primary:hsl(h,.65,.23),accent:hsl((h+35)%360,.6,.23),soft:hsl(h,.5,.89)};
  for(const role of locked)next[role]=colors[role];
  return next;
}
// The original presets expose five swatches; surface is the sixth independent role.
export function seedPaletteFromSwatches(swatches:readonly string[]):Pick<PersonalPalette,'light'|'dark'>{
  if(swatches.length!==5||swatches.some(c=>!normalizeHex(c)))return {light:{...DEFAULT_COLORS.light},dark:{...DEFAULT_COLORS.dark}};
  const [background,text,primary,accent,soft]=swatches;
  const [r,g,b]=[1,3,5].map(i=>parseInt(primary.slice(i,i+2),16)/255);
  const max=Math.max(r,g,b),delta=max-Math.min(r,g,b);
  const hue=delta===0?0:60*(max===r?(g-b)/delta:max===g?(b-r)/delta+2:(r-g)/delta+4);
  // Preserve the actual preset swatches; the editor reports any contrast warnings before activation.
  return {light:{background,surface:'#FFFFFF',text,primary,accent,soft},
    dark:generatePalette('dark',DEFAULT_COLORS.dark,[],hue)};
}
export const DEFAULT_RIBBON=['#7B42F6','#C788F5','#EF79A6','#F79C5B','#F2CE5B','#5AD17A'] as const;
export function blendHex(fg:string,bg:string,fgWeight:number):string{
  const a=normalizeHex(fg),b=normalizeHex(bg);
  if(!a)return b||'#000000';
  if(!b)return a;
  const w=Math.max(0,Math.min(1,fgWeight));
  const ch=[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*w+parseInt(b.slice(i,i+2),16)*(1-w)).toString(16).padStart(2,'0'));
  return ('#'+ch.join('')).toUpperCase();
}
export function readableMuted(text:string,surface:string,background=surface):string{
  for(const w of [0.72,0.82,0.9,1]){
    const candidate=blendHex(text,surface,w);
    if(contrast(candidate,surface)>=4.5&&contrast(candidate,background)>=4.5)return candidate;
  }
  return text;
}
export function widgetPalettePreview(p:PersonalPalette|undefined,theme:'light'|'dark'|'amoled',opacity:number){
  const c=p?.[theme==='light'?'light':'dark'];
  const surface=theme==='amoled'?'#000000':c?.surface??(theme==='dark'?'#120D18':'#FFFFFF');
  const rgb=[1,3,5].map(i=>parseInt(surface.slice(i,i+2),16)).join(', ');
  return {surface:`rgba(${rgb}, ${Math.max(40,Math.min(100,opacity))/100})`,
    title:c?.text??(theme==='light'?'#15101F':'#F6F5F9'),
    accent:c?.primary??(theme==='light'?'#4B1F96':'#D2B2F8'),
    muted:c?readableMuted(c.text,surface,theme==='amoled'?'#000000':c.background):(theme==='light'?'#5C556B':theme==='amoled'?'#A69DB8':'#B8AFC8'),
    read:c?blendHex(c.text,surface,0.58):(theme==='light'?'#7A7289':theme==='amoled'?'#766E85':'#8E84A2'),
    divider:c?.soft??(theme==='light'?'#ECE6F6':theme==='amoled'?'#1F1F26':'#2B2236'),
    ribbon:p?.ribbon&&c?PALETTE_ROLES.map(role=>c[role]):[...DEFAULT_RIBBON]};
}
export function customPaletteVars(colors:PaletteColors,_mode:PaletteMode):Record<string,string>{
  // Six explicit roles; dark "mist" and "lilac" are text tokens in the existing UI.
  return {'--fm-bg':colors.background,'--fm-surface':colors.surface,'--fm-text':colors.text,'--fm-primary':colors.primary,'--fm-accent':colors.accent,'--fm-soft':colors.soft,
    '--fm-primary-ink':readableInk(colors.primary),'--fm-accent-ink':readableInk(colors.accent),
    '--fm-ribbon':`linear-gradient(90deg,${colors.background},${colors.surface},${colors.text},${colors.primary},${colors.accent},${colors.soft})`,
    '--fm-muted':readableMuted(colors.text,colors.surface,colors.background)};
}
export function applyPersonalPalette(root:HTMLElement,p:PersonalPalette|undefined,mode:PaletteMode):void{
  const keys=Object.keys(customPaletteVars(DEFAULT_COLORS.light,'light'));
  for(const key of keys)root.style.removeProperty(key);
  delete root.dataset.personalPalette;delete root.dataset.personalRibbon;
  if(!p||!isPaletteReadable(p))return;
  for(const [key,value] of Object.entries(customPaletteVars(p[mode],mode)))root.style.setProperty(key,value);
  root.dataset.personalPalette='true';
  if(p.ribbon)root.dataset.personalRibbon='true';
}
