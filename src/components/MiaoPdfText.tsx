import {useEffect,useRef,useState} from 'react';
import type {PDFDocumentProxy} from 'pdfjs-dist';
import {pdfTextFromItems} from '../lib/miaoBooks';
export function MiaoPdfText({doc,index,fontSize,continuous,onOriginal}:{doc:PDFDocumentProxy;index:number;fontSize:number;continuous:boolean;onOriginal:()=>void}){
 const ref=useRef<HTMLDivElement>(null),[near,setNear]=useState(!continuous),[text,setText]=useState<string|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{
  if(!continuous){setNear(true);return;}const target=ref.current;if(!target)return;
  if(typeof IntersectionObserver==='undefined'){setNear(true);return;}
  const obs=new IntersectionObserver(entries=>{if(entries[0].isIntersecting){setNear(true);obs.disconnect();}},{root:target.closest('[data-miao-book-page]'),rootMargin:'500px 0px'});
  obs.observe(target);return()=>obs.disconnect();
 },[continuous]);
 useEffect(()=>{setText(null);setFailed(false);},[doc,index]);
 useEffect(()=>{if(!near||text!==null||failed)return;let live=true;
  void (async()=>{try{const p=await doc.getPage(index+1);const c=await p.getTextContent();if(live)setText(pdfTextFromItems(c.items));}catch{if(live)setFailed(true);}})();
  return()=>{live=false;};
 },[doc,index,near,text,failed]);
 return <div ref={ref} className="max-w-prose mx-auto" style={{minWidth:0,maxWidth:'min(100%, 70ch)',fontFamily:'Georgia, serif',fontSize,lineHeight:1.75,overflowWrap:'anywhere'}}>
 {failed||text===''?<div className="space-y-2 py-4 text-sm"><p>{failed?'Testo non leggibile.':'Questa pagina non contiene testo estraibile (potrebbe essere una scansione).'}</p><button className="underline min-h-11" onClick={e=>{e.stopPropagation();onOriginal();}}>Apri pagina originale</button></div>:text===null?<p className="min-h-36 text-sm opacity-60">Estrazione testo…</p>:text.split(/\n{2,}/).map((p,i)=><p key={i} className="mb-5 whitespace-pre-wrap">{p}</p>)}
 </div>;
}
