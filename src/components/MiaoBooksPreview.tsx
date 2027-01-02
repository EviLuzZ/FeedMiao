import {logAppError} from '../lib/errorLogger';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Bookmark,ChevronLeft,ChevronRight,Minus,Plus,X} from 'lucide-react';
import type {PDFDocumentProxy} from 'pdfjs-dist';
import {MiaoBooksLibrary} from './MiaoBooksLibrary';
import {forgetBookCover} from './MiaoBookCover';
import {MiaoBooksGuide} from './MiaoBooksGuide';
import {MiaoPdfText} from './MiaoPdfText';
import {demoEpubBytes,parseEpub} from '../lib/miaoEpub';
import {MiaoPdfPage} from './MiaoPdfPage';
import {openPdf,putPdf,readPdf,removePdf} from '../lib/miaoPdf';
import {BookImportError,bookFileIssue,bookFailure,newBookImportSummary,countBookFailure,bookImportMessage,showFolderSummary,recordBookImportDiagnostics,type BookScanMode} from '../lib/miaoBookImport';
import {useMiaoBooksSync} from '../hooks/useMiaoBooksSync';
import {createQuestReadingClock} from '../lib/miaoQuest';
import {nativeServices} from '../lib/nativeServices';
import {useBackHandler} from '../lib/backNavigation';
import {DEMO_BOOKS,THEMES,initialBookState,normalizeBookState,progressFor,advanceBookPage,markBookOpened,setBookStatus,editImportedBook,deleteImportedBook,toggleBookMark,importTextBook,createPdfBook,createEpubBook,readingGesture,booksGuideSeen,type Book,type BookState,type ReaderTheme} from '../lib/miaoBooks';
const key='feedmiao_miaobooks_preview_v1';
function load(){try{return normalizeBookState(JSON.parse(localStorage.getItem(key)||'null'));}catch{return initialBookState();}}
export function MiaoBooksPreview({onClose,embedded=false,onQuestReading,cloudUid=null,cloudAllowed=false}:{onClose:()=>void;embedded?:boolean;cloudUid?:string|null;cloudAllowed?:boolean;onQuestReading?:(bookId:string,segment:number,seconds:number)=>void}){
 const ref=useRef<HTMLDialogElement>(null),bodyRef=useRef<HTMLDivElement>(null);
 const [state,setState]=useState(load),[selected,setSelected]=useState<string|null>(null),[marksOpen,setMarksOpen]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNotice(''),6500);return()=>window.clearTimeout(timer);},[notice]);
 const current=useRef(state);current.current=state;const questReadRef=useRef(onQuestReading);questReadRef.current=onQuestReading;
 const [guideOpen,setGuideOpen]=useState(false),guideShown=useRef(false);
 const [toolsOpen,setToolsOpen]=useState(false),[epubPages,setEpubPages]=useState<readonly string[]|null>(null);
 const [epubError,setEpubError]=useState('');
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[pdfError,setPdfError]=useState(''),[importing,setImporting]=useState(false);
 const [folderLinked,setFolderLinked]=useState(false);
 const importBusy=useRef(false),alive=useRef(true),scrollFrame=useRef(0),gesture=useRef<{id:number;x:number;y:number;start:number;scroll:number;max:number}|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;cancelAnimationFrame(scrollFrame.current);};},[]);
 const all=[...DEMO_BOOKS,...state.imports],book=all.find(b=>b.id===selected),progress=book?progressFor(state,book):undefined,theme=THEMES[state.theme];
 useEffect(()=>{const modal=ref.current;if(modal&&(!embedded||book)&&!modal.open)modal.showModal();return()=>{if(modal?.open)modal.close();};},[embedded,!!book]);
 useEffect(()=>{if(book&&!guideShown.current&&!booksGuideSeen()){guideShown.current=true;setGuideOpen(true);}},[book?.id]);
 useEffect(()=>{
  setPdf(null);setPdfError('');setEpubPages(null);setEpubError('');
  if(!book)return;
  if(book.format==='epub'){
   let active=true;void (async()=>{try{const bytes=book.id==='epub-demo'?demoEpubBytes():await readPdf(book.id);const parsed=parseEpub(bytes);if(active)setEpubPages(parsed.pages);}catch{if(active)logAppError({source:'ui',message:'MiaoBooks: apertura EPUB non riuscita',localOnly:true});if(active)setEpubError('EPUB non disponibile, danneggiato o protetto.');}})();return()=>{active=false;};
  }
  if(book.format!=='pdf')return;
  let active=true;let close:(()=>Promise<void>)|undefined;
  void (async()=>{try{const opened=await openPdf(await readPdf(book.id));if(!active){await opened.close();return;}close=opened.close;setPdf(opened.doc);}
  catch{if(active)logAppError({source:'ui',message:'MiaoBooks: apertura PDF non riuscita',localOnly:true});if(active)setPdfError('PDF non disponibile, danneggiato o protetto da password.');}})();
  return()=>{active=false;void close?.().catch(()=>{});};
 },[selected]);
 useEffect(()=>{if(!book||!progress||guideOpen||!questReadRef.current||(book.format==='pdf'&&!pdf)||(book.format==='epub'&&!epubPages))return;const page=progress.page,root=bodyRef.current;if(!root)return;const clock=createQuestReadingClock(performance.now(),document.visibilityState==='visible');const act=()=>clock.activity(performance.now());const visibility=()=>clock.visibility(performance.now(),document.visibilityState==='visible');root.addEventListener('scroll',act,{passive:true});root.addEventListener('pointerdown',act);document.addEventListener('visibilitychange',visibility);return()=>{root.removeEventListener('scroll',act);root.removeEventListener('pointerdown',act);document.removeEventListener('visibilitychange',visibility);const seconds=clock.finish(performance.now());if(seconds>=30)questReadRef.current?.(book.id,page,seconds);};},[book?.id,progress?.page,guideOpen,!!pdf,!!epubPages]);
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
   if(Number.isInteger(page)&&page!==progressFor(current.current,book).page)save(advanceBookPage(current.current,book,page));
  });
 }
 function saveLocal(next:BookState,quiet=false){
  try{localStorage.setItem(key,JSON.stringify(next));current.current=next;setState(next);return true;}
  catch{if(!quiet)setNotice('Impossibile salvare: spazio locale insufficiente.');return false;}
 }
 const bookCloud=useMiaoBooksSync(cloudUid,cloudAllowed,state,next=>{saveLocal(next);});
 function save(next:BookState,quiet=false){const before=current.current;if(!saveLocal(next,quiet))return false;bookCloud.record(before,next);return true;}
 function back(){if(marksOpen){setMarksOpen(false);return;}if(book&&toolsOpen){setToolsOpen(false);return;}if(book){setSelected(null);return;}onClose();}
 useBackHandler(!embedded||!!book,150,()=>{back();return true;});
 function choose(b:Book){const opened=markBookOpened(current.current,b);if(opened!==current.current)save(opened);setSelected(b.id);setMarksOpen(false);setToolsOpen(false);}
 useEffect(()=>{if(!book)return;const bridge=(window as Window&{SfogliaNative?:{setBookReadingFullscreen?:(on:boolean)=>void}}).SfogliaNative;try{bridge?.setBookReadingFullscreen?.(true);}catch{}return()=>{try{bridge?.setBookReadingFullscreen?.(false);}catch{}};},[!!book]);
 function setFont(size:number){const root=bodyRef.current;if(!book||!root){save({...current.current,fontSize:size,pdfLayout:'text'});return;}const p=progressFor(current.current,book).page,target=root.querySelector<HTMLElement>('[data-reading-page="'+p+'"]');const ratio=target?Math.max(0,Math.min(1,(root.getBoundingClientRect().top-target.getBoundingClientRect().top)/Math.max(1,target.offsetHeight))):0;if(save({...current.current,fontSize:size,pdfLayout:'text'}))requestAnimationFrame(()=>{const box=bodyRef.current,el=box?.querySelector<HTMLElement>('[data-reading-page="'+p+'"]');if(box&&el)box.scrollTop+=el.getBoundingClientRect().top-box.getBoundingClientRect().top+ratio*el.offsetHeight;});}
 function go(page:number){if(book){if(save(advanceBookPage(current.current,book,page))&&state.mode==='scroll')scrollToPage(page);setMarksOpen(false);}}

 async function importOne(file:File,collection='Importati'){
   const issue=bookFileIssue(file.name,file.size);if(issue)throw new BookImportError(issue);
   const ext=file.name.split('.').at(-1)!.toLowerCase();
   let bytes:Uint8Array<ArrayBuffer>,digest:string;
   try{bytes=new Uint8Array(await file.arrayBuffer());digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');}
   catch(e){throw new BookImportError(bookFailure(e,'read'));}
   const id=ext+'-'+digest.slice(0,36);
   if(current.current.imports.some(b=>b.id===id))return false;
   if(current.current.imports.length>=48)throw new BookImportError('library_limit');
   let b:Book;
   if(ext==='pdf'){
    try{const opened=await openPdf(bytes.slice());try{if(opened.doc.numPages>300)throw new BookImportError('pdf_page_limit');b=createPdfBook(file.name.replace(/\.pdf$/i,''),id,opened.doc.numPages);}finally{await opened.close();}}
    catch(e){throw new BookImportError(bookFailure(e,'pdf'));}
   }else if(ext==='epub'){
    try{const parsed=parseEpub(bytes);b=createEpubBook(parsed.title,id,parsed.pages.length);}catch(e){throw new BookImportError(bookFailure(e,'epub'));}
   }else{
    try{b=importTextBook(file.name.replace(/\.txt$/i,''),new TextDecoder().decode(bytes),id);}catch{throw new BookImportError('text_invalid');}
   }
   if(!alive.current)return false;
   b={...b,collection};
   try{if(b.format)await putPdf(b.id,file);}catch{throw new BookImportError('storage');}
   if(!alive.current){if(b.format)await removePdf(b.id).catch(()=>{});return false;}
   if(!save({...current.current,imports:[...current.current.imports,b]},true)){if(b.format)await removePdf(b.id).catch(()=>{});throw new BookImportError('storage');}
   return true;
 }
 async function importFiles(input:File[]){
   if(!input.length||importBusy.current)return;
   importBusy.current=true;setImporting(true);const summary=newBookImportSummary();
   try{for(const file of input){if(!alive.current)break;try{if(await importOne(file))summary.added++;else summary.skipped++;}catch(e){countBookFailure(summary,bookFailure(e));}}if(alive.current){recordBookImportDiagnostics('files',summary);setNotice(bookImportMessage(summary));}}
   finally{importBusy.current=false;if(alive.current)setImporting(false);}
 }
 async function scanFolder(mode:BookScanMode='automatic'){
   const plugin=nativeServices();if(!plugin?.listBooksFolder||importBusy.current)return;
   importBusy.current=true;setImporting(true);const summary=newBookImportSummary();
   try{
    const result=await plugin.listBooksFolder();if(!alive.current)return;setFolderLinked(result.configured);if(!result.configured)return;
    const cacheKey='feedmiao_miaobooks_folder_index_v1';let seen:Record<string,string>={};
    try{const parsed=JSON.parse(localStorage.getItem(cacheKey)||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))seen=parsed;}catch{}
    summary.truncated=result.truncated;
    for(const entry of result.files){
     if(!alive.current)break;
     const fingerprint=String(entry.size)+':'+String(entry.modified);
     if(entry.modified>0&&seen[entry.id]===fingerprint){summary.skipped++;continue;}
     const issue=bookFileIssue(entry.name,entry.size);
     if(issue){countBookFailure(summary,issue);continue;}
     if(current.current.imports.length>=48){summary.deferred++;continue;}
     try{
      let bytes:Uint8Array<ArrayBuffer>;
      try{const data=await plugin.readBooksFolderFile({id:entry.id});if(!alive.current)break;
       const decoded=atob(data.base64);bytes=Uint8Array.from(decoded,c=>c.charCodeAt(0));
      }catch(e){throw new BookImportError(bookFailure(e,'read'));}
      if(await importOne(new File([bytes],entry.name),entry.collection))summary.added++;else summary.skipped++;
      if(alive.current)seen[entry.id]=fingerprint;
     }catch(e){countBookFailure(summary,bookFailure(e));}
    }
    const clean=Object.fromEntries(result.files.filter(f=>typeof seen[f.id]==='string').map(f=>[f.id,seen[f.id]]));
    try{localStorage.setItem(cacheKey,JSON.stringify(clean));}catch{}
    if(alive.current){recordBookImportDiagnostics('folder',summary);if(showFolderSummary(mode))setNotice(bookImportMessage(summary));}
   }catch{if(alive.current){countBookFailure(summary,'folder_access');recordBookImportDiagnostics('folder',summary);if(mode!=='automatic')setNotice('Cartella non accessibile: selezionala di nuovo.');}}
   finally{importBusy.current=false;if(alive.current)setImporting(false);}
 }
 async function chooseFolder(){
   const plugin=nativeServices();if(!plugin?.pickBooksFolder){setNotice('Cartelle automatiche disponibili nell’app Android.');return;}
   if(importBusy.current)return;
   importBusy.current=true;
   try{const picked=await plugin.pickBooksFolder();if(picked.selected&&alive.current){setFolderLinked(true);importBusy.current=false;await scanFolder(picked.changed===false?'refresh':'initial');}}catch{if(alive.current)setNotice('Autorizzazione alla cartella non disponibile.');}
   finally{importBusy.current=false;}
 }
 async function disconnectFolder(){if(importBusy.current)return;try{await nativeServices()?.forgetBooksFolder();localStorage.removeItem('feedmiao_miaobooks_folder_index_v1');setFolderLinked(false);setNotice('Cartella scollegata, libri offline conservati.');}catch{setNotice('Non è stato possibile scollegare la cartella.');}}
 useEffect(()=>{const timer=window.setTimeout(()=>{if(alive.current)void scanFolder().catch(()=>{});},250);return()=>window.clearTimeout(timer);},[]);
 async function removeBook(b:Book){if(!current.current.imports.some(x=>x.id===b.id))return;if(save(deleteImportedBook(current.current,b.id))){await forgetBookCover(b.id);if(b.format)await removePdf(b.id).catch(()=>setNotice('Libro rimosso, ma non è stato possibile liberare il file locale.'));}}
 const libraryView=<MiaoBooksLibrary state={state} visible={!book} embedded={embedded} importing={importing} notice={notice} onDismissNotice={()=>setNotice('')} onClose={onClose} onChoose={choose} onImport={f=>void importFiles(f)} cloudStatus={bookCloud.status} cloudEnabled={bookCloud.enabled} cloudAvailable={bookCloud.available} onCloudToggle={bookCloud.toggle} folderLinked={folderLinked} onChooseFolder={()=>void chooseFolder()} onRefreshFolder={()=>void scanFolder('refresh')} onDisconnectFolder={()=>void disconnectFolder()} onStatus={(b,status)=>save(setBookStatus(current.current,b,status))} onEdit={(b,title,collection)=>save(editImportedBook(current.current,b.id,title,collection))} onDelete={b=>void removeBook(b)}/>;
 return <>{embedded&&libraryView}<dialog ref={ref} onCancel={e=>{e.preventDefault();back();}} aria-label="Lettore MiaoBooks" data-miao-books data-no-pull-refresh className={'fixed inset-0 m-auto w-full bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist p-0 overflow-hidden backdrop:bg-black/65 '+(book?'w-screen max-w-none h-[100dvh] max-h-none rounded-none':'max-w-[700px] h-[100dvh] max-h-none rounded-none')}>
  <div className="flex flex-col h-full min-h-0">
   {book&&notice&&<p role="status" className="p-2 text-sm text-pal-muted dark:text-pal-lilac">{notice}</p>}
   {!embedded&&libraryView}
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
     {book.format==='pdf'&&pdfError?<p role="alert">{pdfError}</p>:book.format==='epub'&&epubError?<p role="alert">{epubError}</p>:book.format==='pdf'&&!pdf?<p role="status">Apertura PDF…</p>:book.format==='epub'&&!epubPages?<p role="status">Apertura EPUB…</p>:(state.mode==='scroll'?book.pages.map((_,p)=>p):[progress.page]).map(p=><section key={p} data-reading-page={p} className={'relative min-w-0 '+(progress.marks.includes(p)?'pt-10 ':'')+(state.mode==='scroll'?'pb-5 mb-4 border-b border-current/15':'')}>
      {progress.marks.includes(p)&&<button type="button" aria-label={'Rimuovi segnalibro pagina '+(p+1)} onClick={()=>save(toggleBookMark(current.current,book,p))} className="absolute z-[2] top-0 right-0 w-11 h-12 flex justify-center items-start text-pal-royal dark:text-pal-amethyst" style={{color:theme.fg}}><Bookmark fill="currentColor" size={27} strokeWidth={1.5}/></button>}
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
   </div>:null}
  </div>
  {guideOpen&&<MiaoBooksGuide firstBook onClose={()=>setGuideOpen(false)}/>}
 </dialog></>;
}
