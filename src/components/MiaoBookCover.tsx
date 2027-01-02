import { useEffect,useRef,useState } from 'react';
import { BookOpen, Moon, Waves, Sparkles, Flower2, Compass, Mountain, LibraryBig } from 'lucide-react';
import type { Book } from '../lib/miaoBooks';
import { extractEpubCover } from '../lib/miaoEpub';
import { openPdf,readPdf,readCachedBookCover,putCachedBookCover,removeCachedBookCover } from '../lib/miaoPdf';

const demoIcons={sakura:Flower2,neon:Sparkles,arcana:LibraryBig,vesper:Moon,kumo:Waves,luna:Moon,'epub-demo':Compass,'pdf-demo':Mountain};
const canceled=new Set<string>();
let queue:Promise<unknown>=Promise.resolve();
const pending=new Map<string,Promise<Blob|null>>();
const canvasBlob=(canvas:HTMLCanvasElement)=>new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.84));
async function thumbnail(book:Book):Promise<Blob|null>{
 if(canceled.has(book.id))return null;
 const cached=await readCachedBookCover(book.id).catch(()=>undefined);if(cached instanceof Blob&&cached.size<=1024*1024)return cached;
 if(!book.format||book.id==='epub-demo')return null;
 const bytes=await readPdf(book.id);
 const canvas=document.createElement('canvas');
 try{
  if(book.format==='pdf'){
   const opened=await openPdf(bytes);
   try{const p=await opened.doc.getPage(1),base=p.getViewport({scale:1}),v=p.getViewport({scale:Math.min(420/base.width,620/base.height,3)});canvas.width=Math.max(1,Math.ceil(v.width));canvas.height=Math.max(1,Math.ceil(v.height));const ctx=canvas.getContext('2d');if(!ctx)return null;await p.render({canvas,canvasContext:ctx,viewport:v,background:'#ffffff'}).promise;}
   finally{await opened.close();}
  }else{
   const image=extractEpubCover(bytes);if(!image)return null;
   const url=URL.createObjectURL(new Blob([new Uint8Array(image.bytes)],{type:image.mime}));
   try{const img=new Image();img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>24000000)return null;const ratio=Math.min(420/img.naturalWidth,620/img.naturalHeight,1);canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));const ctx=canvas.getContext('2d');if(!ctx)return null;ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);}
   finally{URL.revokeObjectURL(url);}
  }
  const blob=await canvasBlob(canvas);
  if(blob&&!canceled.has(book.id))await putCachedBookCover(book.id,blob).catch(()=>{});
  return blob;
 }finally{canvas.width=1;canvas.height=1;}
}
function getCover(b:Book):Promise<Blob|null>{
 const old=pending.get(b.id);if(old)return old;
 const p=queue.then(()=>thumbnail(b)).catch(()=>null);queue=p;pending.set(b.id,p);void p.finally(()=>pending.delete(b.id));return p;
}
export async function forgetBookCover(id:string){canceled.add(id);await removeCachedBookCover(id).catch(()=>{});}
export function MiaoBookCover({book}:{book:Book}){
 const [url,setUrl]=useState<string|null>(null),[near,setNear]=useState(false);const host=useRef<HTMLDivElement>(null);
 useEffect(()=>{const el=host.current;if(!el)return;if(typeof IntersectionObserver==='undefined'){setNear(true);return;}const o=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setNear(true);o.disconnect();}},{root:el.closest('[data-miao-library-scroll]'),rootMargin:'250px'});o.observe(el);return()=>o.disconnect();},[]);
 useEffect(()=>{let active=true,own:string|undefined;setUrl(null);if(book.format&&near){void getCover(book).then(blob=>{if(active&&blob){own=URL.createObjectURL(blob);setUrl(own);}});}return()=>{active=false;if(own)URL.revokeObjectURL(own);};},[book.id,book.format,near]);
 const Icon=demoIcons[book.id as keyof typeof demoIcons]??BookOpen;
 return <div ref={host} className="absolute inset-0 block">{url?<img src={url} alt="" draggable={false} loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-contain bg-pal-dark-bg"/>:<div className="absolute inset-0 flex flex-col items-center justify-between gap-1 px-2 py-3 text-white text-center overflow-hidden" style={{background:'linear-gradient(155deg,'+book.palette+',#211b31)'}}><div className="absolute inset-[5px] rounded-sm border border-white/30 pointer-events-none"/><span className="relative text-[9px] uppercase tracking-wider opacity-80">{book.format?.toUpperCase()??'MiaoStories'}</span><Icon className="relative w-[34%] h-[27%] shrink-0" strokeWidth={1.3}/><strong className="relative font-editorial text-[clamp(11px,3.55vw,19px)] leading-tight line-clamp-4 break-words max-w-full">{book.title}</strong><span className="relative text-[9px] opacity-80">MiaoBooks</span></div>}</div>;
}
