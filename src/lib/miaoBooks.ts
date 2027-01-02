export type Book={id:string;title:string;collection:string;palette:string;pages:readonly string[];format?:'pdf'|'epub'};
export type ReaderTheme='paper'|'sepia'|'sage'|'night';
export type BookReadingStatus='unread'|'reading'|'read';
export type BookProgress={page:number;marks:number[];status?:BookReadingStatus};
export type ReadingMode='page'|'scroll';
export type BookState={theme:ReaderTheme;fontSize:number;mode:ReadingMode;pdfZoom:number;pdfLayout:'text'|'original';progress:Record<string,BookProgress>;imports:Book[]};
export const THEMES:Record<ReaderTheme,{label:string;bg:string;fg:string;muted:string}>={
 paper:{label:'Chiaro',bg:'#fbfaf8',fg:'#26232a',muted:'#625c68'},
 sepia:{label:'Seppia',bg:'#f3e5ca',fg:'#493524',muted:'#705740'},
 sage:{label:'Salvia',bg:'#e0ebdf',fg:'#253c32',muted:'#42594b'},
 night:{label:'Notte',bg:'#141219',fg:'#dcd6e3',muted:'#aaa3b5'},
};
export const DEMO_PDF:Book={id:'pdf-demo',title:'Atlante di Miaoland (PDF)',collection:'Leggende',palette:'#845865',format:'pdf',pages:['','','']};
export const DEMO_EPUB:Book={id:'epub-demo',title:'Il viaggio di Miao (EPUB)',collection:'Avventure',palette:'#78649d',format:'epub',pages:['','','']};
export const DEMO_BOOKS:readonly Book[]=[
 DEMO_EPUB,DEMO_PDF,
 {id:'sakura',title:'La lanterna di Sakura',collection:'Leggende',palette:'#ad526f',pages:[
 'Quando il sole scivolò dietro le montagne, Sakura accese l’ultima lanterna del villaggio. Il suo riflesso tremò nello stagno e, per un istante, il cielo parve avere due lune.\n\nIl piccolo gatto custode si avvicinò alla riva. Nella quiete sentì un fruscio: qualcuno aveva lasciato un biglietto sotto una pietra, con un disegno di una volpe e una stella.',
 'Sakura seguì il sentiero dei ciliegi. A ogni passo un petalo cadeva sulla sua sciarpa. Nel bosco incontrò una volpe che cercava la strada di casa.\n\nLe offrì la lanterna, e insieme trovarono un ponte nascosto dai rami. Il ponte portava a un giardino che nessuno ricordava.',
 'All’alba la volpe tornò dalla sua famiglia. Sakura riprese la lanterna, ma dentro ora brillava una piccola stella.\n\nDa quel giorno, quando un viandante si perdeva, la luce del villaggio non si spegneva mai.']},
 {id:'neon',title:'Neon e il faro silenzioso',collection:'Avventure',palette:'#5952a6',pages:[
 'Neon viveva in una città sospesa sul mare. Una sera tutti gli schermi si spensero, tranne un piccolo faro all’orizzonte.\n\nInfilò il suo mantello riflettente e salì sulla passerella verso il porto. Per la prima volta udì davvero il rumore delle onde.',
 'Nel faro scoprì un vecchio robot che aveva dimenticato il proprio nome. Il robot conosceva a memoria ogni stella, ma non sapeva più dove fosse la sua casa.\n\nNeon gli propose di disegnare una mappa, usando le luci dei palazzi ancora accese.',
 'La mappa raccontava la storia di una città costruita per guardare le stelle, non soltanto gli schermi. Insieme riaccesero le luci sulla riva.\n\nQuella notte, il robot scelse un nuovo nome: Faro.']},
 {id:'arcana',title:'La biblioteca delle nuvole',collection:'Leggende',palette:'#74649c',pages:[
 'La biblioteca di Arcana galleggiava sopra il continente. Ogni libro aveva una piccola porta di rame. Quando la si apriva, usciva una nuvola con il profumo dei luoghi raccontati.\n\nMisu cercava il volume dei viaggi impossibili.',
 'Una nuvola azzurra la condusse su un’isola di vetro. Sotto i piedi, Misu vide nuotare pesci luminosi.\n\nDecise di scrivere ciò che vedeva, perché nessuna meraviglia andasse perduta.',
 'Al ritorno trovò uno scaffale vuoto, pronto per il suo quaderno. La bibliotecaria sorrise: ogni grande racconto inizia con una curiosità.\n\nMisu sistemò il nuovo libro tra le nuvole.']},
 {id:'vesper',title:'Il giardino di Vesper',collection:'Misteri',palette:'#284f60',pages:[
 'Vesper custodiva un giardino in cui i fiori sbocciavano soltanto di notte. Un mattino trovò un seme argentato sul davanzale.\n\nLo piantò vicino al sentiero, aspettando con pazienza.',
 'Il seme non germogliò per molte notti. Vesper cominciò a raccontargli storie di viaggi lontani.\n\nUna sera dalla terra uscì una foglia trasparente, che rifletteva immagini del mare.',
 'Quando il fiore si aprì, mostrò tutte le storie che aveva ascoltato. Vesper capì che persino i silenzi possono essere pieni di ricordi.\n\nDa allora il giardino accolse ogni viandante desideroso di raccontare.']},
 {id:'kumo',title:'Kumo e le cento vele',collection:'Avventure',palette:'#4e807c',pages:[
 'Kumo sognava di attraversare l’arcipelago. Costruì una barca con cento piccole vele, ognuna cucita con un colore diverso.\n\nIl vento del mattino lo portò oltre le case del porto.',
 'Sulla prima isola un mercante gli insegnò a leggere le correnti. Sulla seconda una gatta pescatrice gli regalò una bussola.\n\nKumo imparò che il viaggio era fatto soprattutto di incontri.',
 'Quando rientrò, le vele portavano piccoli ricordi cuciti lungo il bordo. Kumo le spiegò al sole e invitò gli amici a partire con lui.\n\nLa sua avventura era appena cominciata.']},
 {id:'luna',title:'Il ponte della luna',collection:'Misteri',palette:'#735351',pages:[
 'Luna trovò un ponte che appariva solo quando il cielo era limpido. La prima volta lo attraversò senza sapere dove conducesse.\n\nDall’altra parte c’era una piazza piena di orologi fermi.',
 'Un orologiaio le spiegò che ogni orologio custodiva un ricordo dimenticato. Luna ascoltò il ticchettio di quello più piccolo.\n\nVide il suo primo giorno di scuola e rise.',
 'Decise di portare con sé soltanto il ricordo, lasciando l’orologio al suo posto. Il ponte svanì all’alba.\n\nMa Luna sapeva che avrebbe ritrovato la strada ogni volta che il cielo fosse tornato sereno.']},
];
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const normalizedCollection=(v:unknown)=>typeof v==='string'&&v.trim()?v.trim().slice(0,60):'Importati';
const clamp=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,Math.round(v))):fallback;
export const initialBookState=():BookState=>({theme:'sepia',fontSize:19,mode:'page',pdfZoom:100,pdfLayout:'text',progress:{},imports:[]});
export function normalizeBookState(raw:unknown):BookState{
 const r=record(raw),s=initialBookState();
 if(typeof r.theme==='string'&&Object.hasOwn(THEMES,r.theme))s.theme=r.theme as ReaderTheme;
 s.fontSize=clamp(r.fontSize,14,32,19);
 s.mode=r.mode==='scroll'?'scroll':'page';s.pdfZoom=100;s.pdfLayout=r.pdfLayout==='original'?'original':'text';
 if(Array.isArray(r.imports))for(const rawBook of r.imports.slice(0,48)){
  const b=record(rawBook);
  if(typeof b.id==='string'&&/^epub-[a-f0-9-]{36}$/.test(b.id)&&typeof b.title==='string'&&b.format==='epub'&&Array.isArray(b.pages)&&b.pages.length>0&&b.pages.length<=2500&&b.pages.every(p=>p==='')&&!s.imports.some(x=>x.id===b.id)){
   s.imports.push({id:b.id,title:b.title.slice(0,100),collection:normalizedCollection(b.collection),palette:'#78649d',format:'epub',pages:b.pages});continue;
  }
  if(typeof b.id==='string'&&/^pdf-[a-f0-9-]{36}$/.test(b.id)&&typeof b.title==='string'&&b.format==='pdf'&&Array.isArray(b.pages)&&b.pages.length>0&&b.pages.length<=300&&b.pages.every(p=>p==='')&&!s.imports.some(x=>x.id===b.id)){
   s.imports.push({id:b.id,title:b.title.slice(0,100),collection:normalizedCollection(b.collection),palette:'#4e696f',format:'pdf',pages:b.pages});continue;
  }
  if(typeof b.id!=='string'||!/^txt-[a-f0-9-]{36}$/.test(b.id)||typeof b.title!=='string'||!Array.isArray(b.pages)||!b.pages.length||b.pages.length>600||!b.pages.every(p=>typeof p==='string'&&p.length<=4000)||b.pages.join('').length>400000||s.imports.some(x=>x.id===b.id))continue;
  s.imports.push({id:b.id,title:b.title.slice(0,100),collection:normalizedCollection(b.collection),palette:'#4e696f',pages:b.pages});
 }
 for(const b of [...DEMO_BOOKS,...s.imports]){
  const p=record(record(r.progress)[b.id]);
  if(!Object.keys(p).length)continue;
  s.progress[b.id]={...(p.status==='unread'||p.status==='reading'||p.status==='read'?{status:p.status}:{}),page:clamp(p.page,0,b.pages.length-1,0),marks:Array.isArray(p.marks)?[...new Set(p.marks.filter((n):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<b.pages.length))].sort((a,b)=>a-b):[]};
 }
 return s;
}
export function progressFor(s:BookState,b:Book):BookProgress{return s.progress[b.id]??{page:0,marks:[]};}
export function setBookPage(s:BookState,b:Book,page:number):BookState{return {...s,progress:{...s.progress,[b.id]:{...progressFor(s,b),page:clamp(page,0,b.pages.length-1,0)}}};}
export function toggleBookMark(s:BookState,b:Book,page:number):BookState{
 const p=progressFor(s,b),index=clamp(page,0,b.pages.length-1,0);
 return {...s,progress:{...s.progress,[b.id]:{...p,marks:p.marks.includes(index)?p.marks.filter(n=>n!==index):[...p.marks,index].sort((a,b)=>a-b)}}};
}
export function importTextBook(title:string,text:string,id:string):Book{
 if(!/^txt-[a-f0-9-]{36}$/.test(id)||!text.trim()||text.length>400000)throw new Error('Testo non valido o troppo grande.');
 const pages:string[]=[];let remaining=text.replace(/\r\n?/g,'\n').trim();
 while(remaining.length>4000){let end=remaining.lastIndexOf('\n',3500);if(end<1000)end=remaining.lastIndexOf(' ',3500);if(end<1000)end=3500;pages.push(remaining.slice(0,end).trim());remaining=remaining.slice(end).trimStart();}
 if(remaining)pages.push(remaining);
 return {id,title:title.trim().slice(0,100)||'Senza titolo',collection:'Importati',palette:'#4e696f',pages};
}

export function createPdfBook(title:string,id:string,pageCount:number):Book{
 if(!/^pdf-[a-f0-9-]{36}$/.test(id)||!Number.isInteger(pageCount)||pageCount<1||pageCount>300)throw new Error('PDF non valido o oltre 300 pagine.');
 return {id,title:title.trim().slice(0,100)||'Senza titolo',collection:'Importati',palette:'#4e696f',format:'pdf',pages:Array.from({length:pageCount},()=> '')};
}
export function demoPdfBytes():Uint8Array{
 // Original 3-page, ASCII-only PDF; no links, forms, scripts or embedded images.
 const contents=[
  ['MIAOLAND', 'Atlante di viaggio', 'Capitolo 1 - Il continente delle nuvole', 'Un piccolo gatto attraversa il mare alla ricerca', 'di una terra che appare soltanto all alba.', 'MiaoBooks - documento di prova'],
  ['MIAOLAND', 'Capitolo 2 - Il porto delle lanterne', 'Le barche riposano vicino alle case di legno.', 'Ogni viaggiatore accende una lanterna prima', 'di partire per una nuova avventura.', 'MiaoBooks - documento di prova'],
  ['MIAOLAND', 'Capitolo 3 - La mappa incompleta', 'Il custode del faro traccia i primi sentieri.', 'Oltre le montagne la mappa rimane vuota:', 'tocchera ai lettori immaginare il resto.', 'MiaoBooks - documento di prova']
 ];
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 for(let i=0;i<contents.length;i++){
  const page=4+2*i;
  const stream='0.94 0.9 0.82 rg 0 0 420 595 re f\n0.19 0.13 0.25 rg BT /F1 23 Tf 40 540 Td ('+contents[i][0]+') Tj /F1 13 Tf '+contents[i].slice(1).map(l=>'0 -36 Td ('+l+') Tj').join(' ')+' ET';
  objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(page+1)+' 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
 }
 let pdf='%PDF-1.4\n';const offsets=[0];
 objects.forEach((value,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+value+'\nendobj\n';});
 const xref=pdf.length;pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return new TextEncoder().encode(pdf);
}

export function createEpubBook(title:string,id:string,pageCount:number):Book{
 if(!/^epub-[a-f0-9-]{36}$/.test(id)||!Number.isInteger(pageCount)||pageCount<1||pageCount>2500)throw new Error('EPUB non valido o troppo lungo.');
 return {id,title:title.trim().slice(0,100)||'Senza titolo',collection:'Importati',palette:'#78649d',format:'epub',pages:Array.from({length:pageCount},()=> '')};
}
export function splitReflowText(input:string,max=1600):string[]{
 const paragraphs=input.trim().split(/\n{2,}/).filter(Boolean);const pages:string[]=[];let current='';
 for(let p of paragraphs){
  while(p.length>max){if(current){pages.push(current);current='';}let cut=p.lastIndexOf(' ',max);if(cut<Math.floor(max/2))cut=max;pages.push(p.slice(0,cut).trim());p=p.slice(cut).trimStart();}
  if(!p)continue;if(current.length+p.length+2>max){pages.push(current);current=p;}else current+=(current?'\n\n':'')+p;
 }
 if(current)pages.push(current);return pages;
}
export function pdfTextFromItems(items:readonly unknown[]):string{
 const lines:string[]=[];let line='';let lastY:number|undefined,lastH=0;let gapBefore=false;
 for(const raw of items){
  if(!raw||typeof raw!=='object'||!('str' in raw)||typeof raw.str!=='string')continue;
  const item=raw as {str:string;hasEOL?:boolean;transform?:number[];height?:number};
  const y=item.transform?.[5],h=Math.abs(item.height||item.transform?.[3]||12);
  if(lastY!==undefined&&typeof y==='number'&&Math.abs(y-lastY)>Math.max(h,lastH)*.6){
    if(line.trim())lines.push(line.trim());
    line='';gapBefore=Math.abs(y-lastY)>Math.max(h,lastH)*1.8;
  }
  if(gapBefore){if(lines.length&&lines.at(-1)!=='')lines.push('');gapBefore=false;}
  if(item.str.trim())line+=(line&&!/\s$/.test(line)?' ':'')+item.str.trim();
  if(item.hasEOL&&line.trim()){lines.push(line.trim());line='';}
  if(typeof y==='number'){lastY=y;lastH=h;}
 }
 if(line.trim())lines.push(line.trim());
 // Single PDF line endings are layout artifacts, not paragraph boundaries.
 let result='';for(const l of lines){if(!l){if(result&&!result.endsWith('\n\n'))result+='\n\n';continue;}result+=(result&&!result.endsWith('\n')?' ':'')+l;}
 return result.trim().replace(/\u00ad/g,'');
}

export type ReadingGesture={dx:number;dy:number;maxMovement:number;durationMs:number;scrollDelta:number;cancelled?:boolean};
export function readingGesture(g:ReadingGesture,mode:ReadingMode):'tap'|'next'|'previous'|'none'{
 if(g.cancelled||Math.abs(g.scrollDelta)>3)return 'none';
 if(mode==='page'&&Math.abs(g.dx)>70&&Math.abs(g.dx)>Math.abs(g.dy)*1.5)return g.dx<0?'next':'previous';
 if(g.durationMs<=350&&g.maxMovement<=10&&Math.hypot(g.dx,g.dy)<=10)return 'tap';
 return 'none';
}

const BOOKS_GUIDE_KEY='feedmiao_miaobooks_guide_seen_v1';
export function booksGuideSeen(storage?:Pick<Storage,'getItem'>):boolean{try{return (storage??globalThis.localStorage).getItem(BOOKS_GUIDE_KEY)==='1';}catch{return false;}}
export function completeBooksGuide(storage?:Pick<Storage,'setItem'>):void{try{(storage??globalThis.localStorage).setItem(BOOKS_GUIDE_KEY,'1');}catch{/* optional local preference; reading remains available */}}

export const BOOK_STATUS_LABELS:Record<BookReadingStatus,string>={unread:'Da leggere',reading:'In lettura',read:'Letti'};
export type BookFilter='all'|BookReadingStatus;
export type BookSort='recent'|'title'|'progress';
export function bookStatus(s:BookState,b:Book):BookReadingStatus{
 const p=s.progress[b.id];if(!p)return 'unread';
 return p.status??(b.pages.length>1&&p.page===b.pages.length-1?'read':'reading');
}
export function setBookStatus(s:BookState,b:Book,status:BookReadingStatus):BookState{
 return {...s,progress:{...s.progress,[b.id]:{...progressFor(s,b),status}}};
}
export function markBookOpened(s:BookState,b:Book):BookState{
 return bookStatus(s,b)==='unread'?setBookStatus(s,b,'reading'):s;
}
export function advanceBookPage(s:BookState,b:Book,page:number):BookState{
 const next=setBookPage(s,b,page),p=progressFor(next,b);
 if(p.page===b.pages.length-1&&p.page!==progressFor(s,b).page)return setBookStatus(next,b,'read');
 return bookStatus(s,b)==='unread'?setBookStatus(next,b,'reading'):next;
}
export function bookPercent(s:BookState,b:Book):number{
 const status=bookStatus(s,b);if(status==='unread')return 0;if(status==='read')return 100;
 return Math.min(99,Math.max(1,Math.round((progressFor(s,b).page+1)/b.pages.length*100)));
}
export function selectLibraryBooks(s:BookState,filter:BookFilter,query:string,collection:string|null,sort:BookSort):Book[]{
 const q=query.trim().toLocaleLowerCase('it');
 const books=[...s.imports].reverse().concat(DEMO_BOOKS).filter(b=>(filter==='all'||bookStatus(s,b)===filter)&&(!collection||b.collection===collection)&&(!q||(b.title+' '+b.collection).toLocaleLowerCase('it').includes(q)));
 if(sort==='title')books.sort((a,b)=>a.title.localeCompare(b.title,'it'));else if(sort==='progress')books.sort((a,b)=>bookPercent(s,b)-bookPercent(s,a));
 return books;
}
export function editImportedBook(s:BookState,id:string,title:string,collection:string):BookState{
 return {...s,imports:s.imports.map(b=>b.id===id?{...b,title:title.trim().slice(0,100)||b.title,collection:normalizedCollection(collection)}:b)};
}
export function deleteImportedBook(s:BookState,id:string):BookState{
 if(!s.imports.some(b=>b.id===id))return s;const progress={...s.progress};delete progress[id];return {...s,imports:s.imports.filter(b=>b.id!==id),progress};
}
