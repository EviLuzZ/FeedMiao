import {useEffect,useRef,useState} from 'react';
import type {PDFDocumentProxy} from 'pdfjs-dist';
import type {ReaderTheme} from '../lib/miaoBooks';
const filters:Record<ReaderTheme,string>={paper:'none',sepia:'sepia(0.33)',sage:'grayscale(0.45) sepia(0.25) hue-rotate(70deg)',night:'invert(0.9) hue-rotate(180deg)'};
export function MiaoPdfPage({doc,index,theme,zoom,continuous}:{doc:PDFDocumentProxy;index:number;theme:ReaderTheme;zoom:number;continuous:boolean}){
 const host=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const [near,setNear]=useState(!continuous),[ratio,setRatio]=useState(420/595),[error,setError]=useState('');
 useEffect(()=>{
  if(!continuous){setNear(true);return;}const target=host.current;if(!target)return;
  if(typeof IntersectionObserver==='undefined'){setNear(true);return;}
  const obs=new IntersectionObserver(entries=>setNear(entries[0].isIntersecting),{root:target.closest('[data-miao-book-page]'),rootMargin:'500px 0px'});
  obs.observe(target);return()=>obs.disconnect();
 },[continuous]);
 useEffect(()=>{
  if(!near)return;
  let active=true;let cancel:(()=>void)|undefined;
  const el=canvas.current;if(!el)return;
  setError('');
  void (async()=>{
   try{
    const page=await doc.getPage(index+1);if(!active)return;
    const base=page.getViewport({scale:1});setRatio(base.width/base.height);
    const scale=Math.min(1700/base.width,2200/base.height,3);
    const viewport=page.getViewport({scale});el.width=Math.max(1,Math.ceil(viewport.width));el.height=Math.max(1,Math.ceil(viewport.height));
    const ctx=el.getContext('2d');if(!ctx)throw new Error('Canvas non disponibile');
    const render=page.render({canvas:el,canvasContext:ctx,viewport});
    cancel=()=>render.cancel();await render.promise;
   }catch{if(active)setError('Pagina PDF non leggibile.');}
  })();
  return()=>{active=false;cancel?.();el.width=1;el.height=1;};
 },[doc,index,near]);
 return <div ref={host} className="relative mx-auto overflow-hidden bg-white shadow-sm" style={{width:zoom+'%',aspectRatio:ratio}}>
  {near&&<canvas ref={canvas} aria-label={'Pagina PDF '+(index+1)} className="block h-full w-full" style={{filter:filters[theme]}}/>}
  {error&&<p role="alert" className="absolute inset-0 p-4 text-sm text-red-700">{error}</p>}
 </div>;
}
