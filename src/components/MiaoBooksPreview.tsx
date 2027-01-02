import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,BookOpen,Bookmark,ChevronLeft,ChevronRight,Minus,Plus,Upload,X} from 'lucide-react';
import type {PDFDocumentProxy} from 'pdfjs-dist';
import {MiaoBooksGuide} from './MiaoBooksGuide';
import {MiaoPdfText} from './MiaoPdfText';
import {demoEpubBytes,MAX_EPUB_BYTES,parseEpub} from '../lib/miaoEpub';
import {MiaoPdfPage} from './MiaoPdfPage';
import {MAX_PDF_BYTES,openPdf,putPdf,readPdf,removePdf} from '../lib/miaoPdf';
import {useBackHandler} from '../lib/backNavigation';
import {DEMO_BOOKS,THEMES,initialBookState,normalizeBookState,progressFor,setBookPage,toggleBookMark,importTextBook,createPdfBook,createEpubBook,readingGesture,booksGuideSeen,type Book,type BookState,type ReaderTheme} from '../lib/miaoBooks';
const key='feedmiao_miaobooks_preview_v1';
const button='min-h-11 rounded-xl border border-pal-lilac/60 dark:border-white/15 px-3 text-sm font-medium disabled:opacity-40';
function load(){try{return normalizeBookState(JSON.parse(localStorage.getItem(key)||'null'));}catch{return initialBookState();}}
export function MiaoBooksPreview({onClose}:{onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null),fileRef=useRef<HTMLInputElement>(null),bodyRef=useRef<HTMLDivElement>(null);
 const [state,setState]=useState(load),[selected,setSelected]=useState<string|null>(null),[collection,setCollection]=useState('Tutte'),[marksOpen,setMarksOpen]=useState(false),[notice,setNotice]=useState('');
 const current=useRef(state);current.current=state;
 const [guideOpen,setGuideOpen]=useState(false),guideShown=useRef(false);
 const [toolsOpen,setToolsOpen]=useState(false),[epubPages,setEpubPages]=useState<readonly string[]|null>(null);
 const [epubError,setEpubError]=useState('');
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[pdfError,setPdfError]=useState(''),[importing,setImporting]=useState(false);
 const importBusy=useRef(false),alive=useRef(true),scrollFrame=useRef(0),gesture=useRef<{id:number;x:number;y:number;start:number;scroll:number;max:number}|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;cancelAnimationFrame(scrollFrame.current);};},[]);
 const all=[...DEMO_BOOKS,...state.imports],book=all.find(b=>b.id===selected),progress=book?progressFor(state,book):undefined,theme=THEMES[state.theme];
 useEffect(()=>{const modal=ref.current;if(modal&&!modal.open)modal.showModal();return()=>{if(modal?.open)modal.close();};},[]);
 useEffect(()=>{
  setPdf(null);setPdfError('');setEpubPages(null);setEpubError('');
  if(!book)return;
  if(book.format==='epub'){
   let active=true;void (async()=>{try{const bytes=book.id==='epub-demo'?demoEpubBytes():await readPdf(book.id);const parsed=parseEpub(bytes);if(active)setEpubPages(parsed.pages);}catch{if(active)setEpubError('EPUB non disponibile, danneggiato o protetto.');}})();return()=>{active=false;};
  }
  if(book.format!=='pdf')return;
  let active=true;let close:(()=>Promise<void>)|undefined;
  void (async()=>{try{const opened=await openPdf(await readPdf(book.id));if(!active){await opened.close();return;}close=opened.close;setPdf(opened.doc);}
  catch{if(active)setPdfError('PDF non disponibile, danneggiato o protetto da password.');}})();
  return()=>{active=false;void close?.().catch(()=>{});};
 },[selected]);
 function scrollToPage(page:number){const root=bodyRef.current,target=root?.querySelector<HTMLElement>('[data-reading-page="'+page+'"]');if(root&&target)root.scrollTop+=target.getBoundingClientRect().top-root.getBoundingClientRect().top;}
 useEffect(()=>{if(!bodyRef.current)return;if(state.mode==='page')bodyRef.current.scrollTop=0;},[selected,progress?.page,state.mode]);
 useEffect(()=>{if(state.mode==='scroll'&&book){const f=requestAnimationFrame(()=>scrollToPage(progressFor(current.current,book).page));return()=>cancelAnimationFrame(f);}},[selected,state.mode,!!pdf,!!epubPages,state.pdfLayout]);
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
 function back(){if(marksOpen){setMarksOpen(false);return;}if(book&&toolsOpen){setToolsOpen(false);return;}if(book){setSelected(null);return;}onClose();}
 useBackHandler(true,150,()=>{back();return true;});
 function choose(b:Book){setSelected(b.id);setMarksOpen(false);setToolsOpen(false);if(!guideShown.current&&!booksGuideSeen()){guideShown.current=true;setGuideOpen(true);}}
 useEffect(()=>{if(!book)return;const bridge=(window as Window&{SfogliaNative?:{setBookReadingFullscreen?:(on:boolean)=>void}}).SfogliaNative;try{bridge?.setBookReadingFullscreen?.(true);}catch{}return()=>{try{bridge?.setBookReadingFullscreen?.(false);}catch{}};},[!!book]);
 function setFont(size:number){const root=bodyRef.current;if(!book||!root){save({...current.current,fontSize:size,pdfLayout:'text'});return;}const p=progressFor(current.current,book).page,target=root.querySelector<HTMLElement>('[data-reading-page="'+p+'"]');const ratio=target?Math.max(0,Math.min(1,(root.getBoundingClientRect().top-target.getBoundingClientRect().top)/Math.max(1,target.offsetHeight))):0;if(save({...current.current,fontSize:size,pdfLayout:'text'}))requestAnimationFrame(()=>{const box=bodyRef.current,el=box?.querySelector<HTMLElement>('[data-reading-page="'+p+'"]');if(box&&el)box.scrollTop+=el.getBoundingClientRect().top-box.getBoundingClientRect().top+ratio*el.offsetHeight;});}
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
   }else if(/\.epub$/i.test(file.name)){
    if(file.size>MAX_EPUB_BYTES)throw new Error('EPUB troppo grande: massimo 20 MB.');
    const parsed=parseEpub(new Uint8Array(await file.arrayBuffer()));b=createEpubBook(parsed.title,'epub-'+crypto.randomUUID(),parsed.pages.length);
    if(!alive.current)return;await putPdf(b.id,file);
   }else{
    if(!/\.txt$/i.test(file.name)||file.size>400000)throw new Error('Importa EPUB o PDF fino a 20 MB, oppure TXT fino a 400 KB.');
    b=importTextBook(file.name.replace(/\.txt$/i,''),await file.text(),'txt-'+crypto.randomUUID());
   }
   if(!alive.current){if(b.format==='pdf'||b.format==='epub')await removePdf(b.id);return;}
   if(save({...current.current,imports:[...current.current.imports,b]})){setCollection('Importati');choose(b);}
   else if(b.format==='pdf'||b.format==='epub')await removePdf(b.id);
  }catch(e){if(alive.current)setNotice(e instanceof Error?e.message:'Importazione non riuscita.');}
  finally{importBusy.current=false;if(alive.current)setImporting(false);}
 }
 return <dialog ref={ref} onCancel={e=>{e.preventDefault();back();}} aria-label="MiaoBooks – anteprima" data-miao-books data-no-pull-refresh className={'fixed inset-0 m-auto w-full bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist p-0 overflow-hidden backdrop:bg-black/65 '+(book?'w-screen max-w-none h-[100dvh] max-h-none rounded-none':'max-w-[700px] h-[94dvh] max-h-[94dvh] rounded-3xl')}>
  <div className="flex flex-col h-full min-h-0">
   {!book&&<header className="flex items-center justify-between gap-2 px-3 py-2 border-b border-pal-lilac/60 dark:border-white/10">
    <BookOpen size={24} className="text-pal-royal dark:text-pal-amethyst shrink-0"/>
    <h2 className="font-editorial text-xl font-bold flex-1 truncate">MiaoBooks</h2><button className={button+' !px-2'} aria-label="Chiudi MiaoBooks" onClick={onClose}><X size={20}/></button>
   </header>}
   {notice&&<p role="status" className="p-2 text-sm text-red-600 dark:text-red-300">{notice}</p>}
   {book&&progress?<div className="relative flex flex-col flex-1 min-h-0 overflow-hidden" style={{background:theme.bg,color:theme.fg}}>
    <button className="sr-only focus:not-sr-only" onClick={()=>setToolsOpen(v=>!v)} aria-expanded={toolsOpen}>Mostra o nascondi comandi di lettura</button>
    <div ref={bodyRef} onScroll={trackScroll}
     onPointerDown={e=>{if(!e.isPrimary){gesture.current=null;return;}if((e.target as HTMLElement).closest('button,a,input'))return;gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,start:performance.now(),scroll:bodyRef.current?.scrollTop??0,max:0};}}
     onPointerMove={e=>{const g=gesture.current;if(g&&g.id===e.pointerId)g.max=Math.max(g.max,Math.hypot(e.clientX-g.x,e.clientY-g.y));}}
     onPointerCancel={()=>{gesture.current=null;}}
     onPointerUp={e=>{const g=gesture.current;gesture.current=null;if(!g||g.id!==e.pointerId||window.getSelection()?.toString())return;
      const action=readingGesture({dx:e.clientX-g.x,dy:e.clientY-g.y,maxMovement:g.max,durationMs:performance.now()-g.start,scrollDelta:(bodyRef.current?.scrollTop??0)-g.scroll},state.mode);
      if(action==='tap')setToolsOpen(v=>!v);else if(action==='next'||action==='previous')go(Math.max(0,Math.min(book.pages.length-1,progress.page+(action==='next'?1:-1))));
     }}
     className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain px-5 sm:px-7 py-6" style={{touchAction:'pan-y'}} data-miao-book-page>
     {book.format==='pdf'&&pdfError?<p role="alert">{pdfError}</p>:book.format==='epub'&&epubError?<p role="alert">{epubError}</p>:book.format==='pdf'&&!pdf?<p role="status">Apertura PDF…</p>:book.format==='epub'&&!epubPages?<p role="status">Apertura EPUB…</p>:(state.mode==='scroll'?book.pages.map((_,p)=>p):[progress.page]).map(p=><section key={p} data-reading-page={p} className={'min-w-0 '+(state.mode==='scroll'?'pb-5 mb-4 border-b border-current/15':'')}>
      {state.mode==='scroll'&&<p className="text-xs uppercase tracking-widest mb-3" style={{color:theme.muted}}>Pagina {p+1}</p>}
      {book.format==='pdf'&&pdf?(state.pdfLayout==='original'?<MiaoPdfPage doc={pdf} index={p} theme={state.theme} zoom={100} continuous={state.mode==='scroll'}/>:<MiaoPdfText doc={pdf} index={p} fontSize={state.fontSize} continuous={state.mode==='scroll'} onOriginal={()=>save({...current.current,pdfLayout:'original'})}/>):<article className="w-full min-w-0 max-w-prose mx-auto" style={{fontSize:state.fontSize,lineHeight:1.75,fontFamily:'Georgia, serif',overflowWrap:'anywhere',wordBreak:'break-word'}}>
       {(book.format==='epub'?epubPages?.[p]??'':book.pages[p]).split(/\n+/).map((text,index)=><p key={index} className="mb-5 whitespace-pre-wrap">{text}</p>)}
      </article>}
     </section>)}
    </div>
    {toolsOpen&&<div data-miao-reader-tools className="absolute inset-x-0 bottom-0 z-10 rounded-t-2xl shadow-2xl border-t border-current/20 p-3 space-y-3 max-h-[80%] overflow-y-auto" style={{background:theme.bg,color:theme.fg,paddingBottom:'max(12px, env(safe-area-inset-bottom))'}}>
     <div className="flex items-center gap-2"><button className="min-w-11 h-11 flex items-center justify-center" aria-label="Torna alla libreria" onClick={()=>{setSelected(null);setMarksOpen(false);setToolsOpen(false);}}><ArrowLeft size={20}/></button><strong className="flex-1 min-w-0 truncate text-sm">{book.title}</strong><button className="min-w-11 h-11 flex items-center justify-center" aria-label="Nascondi menu" onClick={()=>{setToolsOpen(false);setMarksOpen(false);}}><X size={20}/></button></div>
     <div className="flex flex-wrap gap-2 items-center">
      <button className="w-11 h-11 flex items-center justify-center rounded-xl border border-current/25 disabled:opacity-40" aria-label="Riduci testo" disabled={state.fontSize<=14} onClick={()=>setFont(Math.max(14,state.fontSize-2))}><Minus size={20}/></button>
      <span className="text-sm tabular-nums min-w-8 text-center" aria-label="Dimensione testo">{state.fontSize}</span>
      <button className="w-11 h-11 flex items-center justify-center rounded-xl border border-current/25 disabled:opacity-40" aria-label="Ingrandisci testo" disabled={state.fontSize>=32} onClick={()=>setFont(Math.min(32,state.fontSize+2))}><Plus size={20}/></button>
      <button className="ml-auto w-11 h-11 flex items-center justify-center rounded-xl border border-current/25" aria-label={progress.marks.includes(progress.page)?'Rimuovi segnalibro':'Aggiungi segnalibro'} aria-pressed={progress.marks.includes(progress.page)} onClick={()=>save(toggleBookMark(current.current,book,progress.page))}><Bookmark size={20} fill={progress.marks.includes(progress.page)?'currentColor':'none'}/></button>
      <button className="min-h-11 rounded-xl px-2 text-sm border border-current/25" aria-expanded={marksOpen} onClick={()=>setMarksOpen(!marksOpen)}>Segnalibri ({progress.marks.length})</button>
     </div>
     <div className="flex gap-2" aria-label="Modalità lettura">{([["page","Sfoglia"],["scroll","Scorrimento"]] as const).map(([m,label])=><button key={m} aria-pressed={state.mode===m} className="flex-1 rounded-xl min-h-11 border border-current/25 text-sm" style={{fontWeight:state.mode===m?700:400,background:state.mode===m?theme.muted+"22":"transparent"}} onClick={()=>save({...current.current,mode:m})}>{label}</button>)}</div>
     {book.format==='pdf'&&<div className="flex gap-2" aria-label="Formato PDF">{([["text","Testo adattato"],["original","Pagina originale"]] as const).map(([m,label])=><button key={m} aria-pressed={state.pdfLayout===m} className="flex-1 rounded-xl min-h-11 border border-current/25 text-sm" style={{fontWeight:state.pdfLayout===m?700:400,background:state.pdfLayout===m?theme.muted+"22":"transparent"}} onClick={()=>save({...current.current,pdfLayout:m})}>{label}</button>)}</div>}
     <div className="flex gap-2" aria-label="Colore pagina">{(Object.keys(THEMES) as ReaderTheme[]).map(t=><button key={t} aria-pressed={state.theme===t} className="flex-1 rounded-xl min-h-11 px-1 text-[11px] font-medium" style={{background:THEMES[t].bg,color:THEMES[t].fg,border:state.theme===t?'2px solid currentColor':'1px solid currentColor'}} onClick={()=>save({...current.current,theme:t})}>{THEMES[t].label}</button>)}</div>
     {marksOpen&&<div className="max-h-24 overflow-auto flex flex-wrap gap-2">{progress.marks.length?progress.marks.map(p=><button key={p} className="rounded-lg border border-current/25 min-h-10 px-3 text-sm" onClick={()=>go(p)}>Pagina {p+1}</button>):<span className="text-sm">Nessun segnalibro.</span>}</div>}
     <div className="h-1 rounded-full overflow-hidden" style={{background:theme.muted+'40'}}><div className="h-full rounded-full" style={{background:theme.fg,width:(progress.page+1)/book.pages.length*100+'%'}}/></div>
     <div className="flex items-center justify-between gap-2"><button aria-label="Pagina precedente" disabled={progress.page===0} className="w-11 h-11 flex items-center justify-center rounded-xl border border-current/25 disabled:opacity-30" onClick={()=>go(progress.page-1)}><ChevronLeft size={24}/></button><span className="text-xs tabular-nums">{progress.page+1} / {book.pages.length}</span><button aria-label="Pagina successiva" disabled={progress.page===book.pages.length-1} className="w-11 h-11 flex items-center justify-center rounded-xl border border-current/25 disabled:opacity-30" onClick={()=>go(progress.page+1)}><ChevronRight size={24}/></button></div>
    </div>}
   </div>:<div className="flex-1 min-h-0 overflow-auto overscroll-contain p-3 space-y-4">
    <div className="flex gap-2 items-center justify-between"><p className="text-sm text-pal-muted dark:text-pal-lilac">Libreria di prova · solo locale</p><button className={button+' flex items-center gap-1'} disabled={importing} onClick={()=>fileRef.current?.click()}><Upload size={15}/> {importing?'Caricamento…':'Importa'}</button><input ref={fileRef} type="file" accept=".txt,text/plain,.pdf,application/pdf,.epub,application/epub+zip" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';void importFile(f);}}/></div>
    <div className="flex flex-wrap gap-2" aria-label="Collezioni">{['Tutte','Leggende','Avventure','Misteri','Importati'].map(c=><button key={c} aria-pressed={collection===c} onClick={()=>setCollection(c)} className={button+' '+(collection===c?'bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg':'')}>{c}</button>)}</div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
    {all.filter(b=>collection==='Tutte'||b.collection===collection).map(b=><button key={b.id} className="min-w-0 text-left rounded-2xl border border-pal-lilac/60 dark:border-white/10 p-2 flex flex-col gap-2" onClick={()=>choose(b)}>
     <div className="w-full aspect-[4/5] max-h-52 relative overflow-hidden rounded-xl p-3 flex flex-col items-center justify-center text-white text-center shadow-inner" style={{background:'linear-gradient(145deg,'+b.palette+',#211b31)'}}><span className="absolute inset-2 rounded-lg border border-white/30"/><BookOpen size={35} className="mb-2"/><strong className="font-editorial text-sm">{b.title}</strong><span className="text-[10px] mt-1">{b.collection==='Importati'?'Documento personale':'MiaoStories'}</span></div>
     <span className="text-xs font-medium text-pal-muted dark:text-pal-lilac">{b.collection}{b.format?' · '+b.format.toUpperCase():''}</span><span className="text-xs tabular-nums">{state.progress[b.id]?'Riprendi · pagina '+(progressFor(state,b).page+1):'Inizia a leggere'}</span>
    </button>)}
    </div>
    {collection==='Importati'&&!state.imports.length&&<p className="text-sm text-pal-muted dark:text-pal-lilac">Importa un tuo EPUB, PDF o TXT per provare la lettura.</p>}
    <p className="text-xs text-pal-muted dark:text-pal-lilac">Tocca una pagina per visualizzare i comandi: lo scorrimento non li apre. Racconti originali di prova, realizzati con assistenza AI. Nessun XP o sincronizzazione in questa anteprima.</p>
   </div>}
  </div>
  {guideOpen&&<MiaoBooksGuide firstBook onClose={()=>setGuideOpen(false)}/>}
 </dialog>;
}
