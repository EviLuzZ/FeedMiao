import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,BookOpen,Bookmark,ChevronLeft,ChevronRight,Minus,Plus,Upload,X} from 'lucide-react';
import type {PDFDocumentProxy} from 'pdfjs-dist';
import {MiaoPdfPage} from './MiaoPdfPage';
import {MAX_PDF_BYTES,openPdf,putPdf,readPdf,removePdf} from '../lib/miaoPdf';
import {useBackHandler} from '../lib/backNavigation';
import {DEMO_BOOKS,THEMES,initialBookState,normalizeBookState,progressFor,setBookPage,toggleBookMark,importTextBook,createPdfBook,type Book,type BookState,type ReaderTheme} from '../lib/miaoBooks';
const key='feedmiao_miaobooks_preview_v1';
const button='min-h-11 rounded-xl border border-pal-lilac/60 dark:border-white/15 px-3 text-sm font-medium disabled:opacity-40';
function load(){try{return normalizeBookState(JSON.parse(localStorage.getItem(key)||'null'));}catch{return initialBookState();}}
export function MiaoBooksPreview({onClose}:{onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null),fileRef=useRef<HTMLInputElement>(null),bodyRef=useRef<HTMLDivElement>(null);
 const [state,setState]=useState(load),[selected,setSelected]=useState<string|null>(null),[collection,setCollection]=useState('Tutte'),[marksOpen,setMarksOpen]=useState(false),[notice,setNotice]=useState('');
 const current=useRef(state);current.current=state;
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[pdfError,setPdfError]=useState(''),[importing,setImporting]=useState(false);
 const importBusy=useRef(false),alive=useRef(true),scrollFrame=useRef(0),touchStart=useRef<[number,number]|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;cancelAnimationFrame(scrollFrame.current);};},[]);
 const all=[...DEMO_BOOKS,...state.imports],book=all.find(b=>b.id===selected),progress=book?progressFor(state,book):undefined,theme=THEMES[state.theme];
 useEffect(()=>{const modal=ref.current;if(modal&&!modal.open)modal.showModal();return()=>{if(modal?.open)modal.close();};},[]);
 useEffect(()=>{
  setPdf(null);setPdfError('');
  if(!book||book.format!=='pdf')return;
  let active=true;let close:(()=>Promise<void>)|undefined;
  void (async()=>{try{const opened=await openPdf(await readPdf(book.id));if(!active){await opened.close();return;}close=opened.close;setPdf(opened.doc);}
  catch{if(active)setPdfError('PDF non disponibile, danneggiato o protetto da password.');}})();
  return()=>{active=false;void close?.().catch(()=>{});};
 },[selected]);
 function scrollToPage(page:number){const root=bodyRef.current,target=root?.querySelector<HTMLElement>('[data-reading-page="'+page+'"]');if(root&&target)root.scrollTop+=target.getBoundingClientRect().top-root.getBoundingClientRect().top;}
 useEffect(()=>{if(!bodyRef.current)return;if(state.mode==='page')bodyRef.current.scrollTop=0;},[selected,progress?.page,state.mode]);
 useEffect(()=>{if(state.mode==='scroll'&&book){const f=requestAnimationFrame(()=>scrollToPage(progressFor(current.current,book).page));return()=>cancelAnimationFrame(f);}},[selected,state.mode,!!pdf]);
 function trackScroll(){
  if(state.mode!=='scroll'||!book||scrollFrame.current)return;
  scrollFrame.current=requestAnimationFrame(()=>{scrollFrame.current=0;const root=bodyRef.current;if(!root)return;
   const line=root.getBoundingClientRect().top+Math.min(root.clientHeight*.25,100);
   const blocks=Array.from(root.querySelectorAll<HTMLElement>('[data-reading-page]'));
   const visible=blocks.find(b=>b.getBoundingClientRect().bottom>line)??blocks.at(-1);
   const page=Number(visible?.dataset.readingPage);
   if(Number.isInteger(page)&&page!==progressFor(current.current,book).page)save(setBookPage(current.current,book,page));
  });
 }
 function save(next:BookState){
  try{localStorage.setItem(key,JSON.stringify(next));current.current=next;setState(next);setNotice('');return true;}
  catch{setNotice('Impossibile salvare: spazio locale insufficiente.');return false;}
 }
 function back(){if(marksOpen){setMarksOpen(false);return;}if(book){setSelected(null);return;}onClose();}
 useBackHandler(true,150,()=>{back();return true;});
 function choose(b:Book){setSelected(b.id);setMarksOpen(false);}
 function go(page:number){if(book){if(save(setBookPage(current.current,book,page))&&state.mode==='scroll')scrollToPage(page);setMarksOpen(false);}}
 async function importFile(file:File|undefined){
  if(!file||importBusy.current)return;
  importBusy.current=true;setImporting(true);
  try{
   if(current.current.imports.length>=8)throw new Error('Massimo 8 libri importati in questa prova.');
   let b:Book;
   if(/\.pdf$/i.test(file.name)){
    if(file.size>MAX_PDF_BYTES)throw new Error('PDF troppo grande: massimo 20 MB.');
    const opened=await openPdf(new Uint8Array(await file.arrayBuffer()));
    try{b=createPdfBook(file.name.replace(/\.pdf$/i,''),'pdf-'+crypto.randomUUID(),opened.doc.numPages);}
    finally{await opened.close();}
    if(!alive.current)return;
    await putPdf(b.id,file);
   }else{
    if(!/\.txt$/i.test(file.name)||file.size>400000)throw new Error('Importa un TXT fino a 400 KB oppure un PDF fino a 20 MB.');
    b=importTextBook(file.name.replace(/\.txt$/i,''),await file.text(),'txt-'+crypto.randomUUID());
   }
   if(!alive.current){if(b.format==='pdf')await removePdf(b.id);return;}
   if(save({...current.current,imports:[...current.current.imports,b]})){setCollection('Importati');choose(b);}
   else if(b.format==='pdf')await removePdf(b.id);
  }catch(e){if(alive.current)setNotice(e instanceof Error?e.message:'Importazione non riuscita.');}
  finally{importBusy.current=false;if(alive.current)setImporting(false);}
 }
 return <dialog ref={ref} onCancel={e=>{e.preventDefault();back();}} aria-label="MiaoBooks – anteprima" data-miao-books data-no-pull-refresh className="fixed inset-0 m-auto w-full max-w-[700px] h-[94dvh] max-h-[94dvh] rounded-3xl bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist p-0 overflow-hidden backdrop:bg-black/65">
  <div className="flex flex-col h-full min-h-0">
   <header className="flex items-center justify-between gap-2 px-3 py-2 border-b border-pal-lilac/60 dark:border-white/10">
    {book?<button className={button+' !px-2'} aria-label="Torna alla libreria" onClick={()=>{setSelected(null);setMarksOpen(false);}}><ArrowLeft size={20}/></button>:<BookOpen size={24} className="text-pal-royal dark:text-pal-amethyst shrink-0"/>}
    <h2 className="font-editorial text-xl font-bold flex-1 truncate">{book?book.title:'MiaoBooks'}</h2><button className={button+' !px-2'} aria-label="Chiudi MiaoBooks" onClick={onClose}><X size={20}/></button>
   </header>
   {notice&&<p role="status" className="p-2 text-sm text-red-600 dark:text-red-300">{notice}</p>}
   {book&&progress?<div className="flex flex-col flex-1 min-h-0" style={{background:theme.bg,color:theme.fg}}>
    <div className="flex flex-wrap gap-2 items-center px-3 py-2 border-b border-current/15">
     <button className="w-11 h-11 flex items-center justify-center rounded-xl border border-current/25" aria-label={book.format==='pdf'?'Riduci zoom':'Riduci testo'} disabled={book.format==='pdf'?state.pdfZoom<=75:state.fontSize<=14} onClick={()=>save(book.format==='pdf'?{...current.current,pdfZoom:Math.max(75,state.pdfZoom-25)}:{...current.current,fontSize:Math.max(14,state.fontSize-2)})}><Minus size={20}/></button>
     <span className="text-sm tabular-nums min-w-8 text-center" aria-label={book.format==='pdf'?'Zoom PDF':'Dimensione testo'}>{book.format==='pdf'?state.pdfZoom+'%':state.fontSize}</span>
     <button className="w-11 h-11 flex items-center justify-center rounded-xl border border-current/25" aria-label={book.format==='pdf'?'Ingrandisci zoom':'Ingrandisci testo'} disabled={book.format==='pdf'?state.pdfZoom>=200:state.fontSize>=32} onClick={()=>save(book.format==='pdf'?{...current.current,pdfZoom:Math.min(200,state.pdfZoom+25)}:{...current.current,fontSize:Math.min(32,state.fontSize+2)})}><Plus size={20}/></button>
     <button className="ml-auto w-11 h-11 flex items-center justify-center rounded-xl border border-current/25" aria-label={progress.marks.includes(progress.page)?'Rimuovi segnalibro':'Aggiungi segnalibro'} aria-pressed={progress.marks.includes(progress.page)} onClick={()=>save(toggleBookMark(current.current,book,progress.page))}><Bookmark size={20} fill={progress.marks.includes(progress.page)?'currentColor':'none'}/></button>
     <button className="min-h-11 rounded-xl px-2 text-sm border border-current/25" aria-expanded={marksOpen} onClick={()=>setMarksOpen(!marksOpen)}>Segnalibri ({progress.marks.length})</button>
     <div className="flex gap-2 w-full" aria-label="Modalità lettura">{([["page","Sfoglia"],["scroll","Scorrimento"]] as const).map(([m,label])=><button key={m} aria-pressed={state.mode===m} className="flex-1 rounded-xl min-h-11 border border-current/25 text-sm" style={{fontWeight:state.mode===m?700:400,background:state.mode===m?theme.muted+"22":"transparent"}} onClick={()=>save({...current.current,mode:m})}>{label}</button>)}</div>
     <div className="flex gap-2 w-full" aria-label="Colore pagina">{(Object.keys(THEMES) as ReaderTheme[]).map(t=><button key={t} aria-pressed={state.theme===t} className="flex-1 rounded-xl min-h-11 px-1 text-[11px] font-medium" style={{background:THEMES[t].bg,color:THEMES[t].fg,border:state.theme===t?'2px solid currentColor':'1px solid currentColor'}} onClick={()=>save({...current.current,theme:t})}>{THEMES[t].label}</button>)}</div>
    </div>
    {marksOpen&&<div className="max-h-32 overflow-auto px-3 py-2 border-b border-current/25 flex flex-wrap gap-2">{progress.marks.length?progress.marks.map(p=><button key={p} className="rounded-lg border border-current/25 min-h-10 px-3 text-sm" onClick={()=>go(p)}>Pagina {p+1}</button>):<span className="text-sm">Nessun segnalibro.</span>}</div>}
    <div ref={bodyRef} onScroll={trackScroll} onTouchStart={e=>{if(state.mode==='page')touchStart.current=[e.touches[0].clientX,e.touches[0].clientY];}} onTouchEnd={e=>{const start=touchStart.current;touchStart.current=null;if(!start||state.mode!=='page'||(book.format==='pdf'&&state.pdfZoom>100))return;const dx=e.changedTouches[0].clientX-start[0],dy=e.changedTouches[0].clientY-start[1];if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.5)go(Math.max(0,Math.min(book.pages.length-1,progress.page+(dx<0?1:-1))));}} className="flex-1 min-h-0 overflow-auto overscroll-contain px-3 sm:px-7 py-4" data-miao-book-page>
     {book.format==='pdf'&&pdfError?<p role="alert">{pdfError}</p>:book.format==='pdf'&&!pdf?<p role="status">Apertura PDF…</p>:(state.mode==='scroll'?book.pages.map((_,p)=>p):[progress.page]).map(p=><section key={p} data-reading-page={p} className={state.mode==='scroll'?'pb-5 mb-4 border-b border-current/15':''}>
      <p className="text-xs uppercase tracking-widest mb-3" style={{color:theme.muted}}>Pagina {p+1}</p>
      {book.format==='pdf'&&pdf?<MiaoPdfPage doc={pdf} index={p} theme={state.theme} zoom={state.pdfZoom} continuous={state.mode==='scroll'}/>:<article className="max-w-prose mx-auto" style={{fontSize:state.fontSize,lineHeight:1.75,fontFamily:'Georgia, serif',overflowWrap:'anywhere'}}>
       {book.pages[p].split(/\n+/).map((text,index)=><p key={index} className="mb-5 whitespace-pre-wrap">{text}</p>)}
      </article>}
     </section>)}
    </div>
    <footer className="px-3 py-2 border-t border-current/20">
     <div className="h-1 rounded-full overflow-hidden mb-2" style={{background:theme.muted+'40'}}><div className="h-full rounded-full" style={{background:theme.fg,width:(progress.page+1)/book.pages.length*100+'%'}}/></div>
     <div className="flex items-center justify-between gap-2"><button aria-label="Pagina precedente" disabled={progress.page===0} className="w-11 h-11 flex items-center justify-center rounded-xl border border-current/25 disabled:opacity-30" onClick={()=>go(progress.page-1)}><ChevronLeft size={24}/></button><span className="text-xs tabular-nums">{progress.page+1} / {book.pages.length}</span><button aria-label="Pagina successiva" disabled={progress.page===book.pages.length-1} className="w-11 h-11 flex items-center justify-center rounded-xl border border-current/25 disabled:opacity-30" onClick={()=>go(progress.page+1)}><ChevronRight size={24}/></button></div>
    </footer>
   </div>:<div className="flex-1 min-h-0 overflow-auto overscroll-contain p-3 space-y-4">
    <div className="flex gap-2 items-center justify-between"><p className="text-sm text-pal-muted dark:text-pal-lilac">Libreria di prova · solo locale</p><button className={button+' flex items-center gap-1'} disabled={importing} onClick={()=>fileRef.current?.click()}><Upload size={15}/> {importing?'Caricamento…':'PDF / TXT'}</button><input ref={fileRef} type="file" accept=".txt,text/plain,.pdf,application/pdf" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';void importFile(f);}}/></div>
    <div className="flex flex-wrap gap-2" aria-label="Collezioni">{['Tutte','Leggende','Avventure','Misteri','Importati'].map(c=><button key={c} aria-pressed={collection===c} onClick={()=>setCollection(c)} className={button+' '+(collection===c?'bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg':'')}>{c}</button>)}</div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
    {all.filter(b=>collection==='Tutte'||b.collection===collection).map(b=><button key={b.id} className="min-w-0 text-left rounded-2xl border border-pal-lilac/60 dark:border-white/10 p-2 flex flex-col gap-2" onClick={()=>choose(b)}>
     <div className="w-full aspect-[4/5] max-h-52 relative overflow-hidden rounded-xl p-3 flex flex-col items-center justify-center text-white text-center shadow-inner" style={{background:'linear-gradient(145deg,'+b.palette+',#211b31)'}}><span className="absolute inset-2 rounded-lg border border-white/30"/><BookOpen size={35} className="mb-2"/><strong className="font-editorial text-sm">{b.title}</strong><span className="text-[10px] mt-1">{b.collection==='Importati'?'Documento personale':'MiaoStories'}</span></div>
     <span className="text-xs font-medium text-pal-muted dark:text-pal-lilac">{b.collection}{b.format==='pdf'?' · PDF':''}</span><span className="text-xs tabular-nums">{state.progress[b.id]?'Riprendi · pagina '+(progressFor(state,b).page+1):'Inizia a leggere'}</span>
    </button>)}
    </div>
    {collection==='Importati'&&!state.imports.length&&<p className="text-sm text-pal-muted dark:text-pal-lilac">Importa un tuo PDF o TXT per provare la lettura.</p>}
    <p className="text-xs text-pal-muted dark:text-pal-lilac">Racconti di fantasia originali di prova, realizzati con assistenza AI. Nessun XP o sincronizzazione in questa anteprima.</p>
   </div>}
  </div>
 </dialog>;
}
