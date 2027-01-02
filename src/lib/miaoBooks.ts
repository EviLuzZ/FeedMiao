export type Book={id:string;title:string;collection:string;palette:string;pages:readonly string[]};
export type ReaderTheme='paper'|'sepia'|'sage'|'night';
export type BookProgress={page:number;marks:number[]};
export type BookState={theme:ReaderTheme;fontSize:number;progress:Record<string,BookProgress>;imports:Book[]};
export const THEMES:Record<ReaderTheme,{label:string;bg:string;fg:string;muted:string}>={
 paper:{label:'Chiaro',bg:'#fbfaf8',fg:'#26232a',muted:'#625c68'},
 sepia:{label:'Seppia',bg:'#f3e5ca',fg:'#493524',muted:'#705740'},
 sage:{label:'Salvia',bg:'#e0ebdf',fg:'#253c32',muted:'#42594b'},
 night:{label:'Notte',bg:'#141219',fg:'#dcd6e3',muted:'#aaa3b5'},
};
export const DEMO_BOOKS:readonly Book[]=[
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
const clamp=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,Math.round(v))):fallback;
export const initialBookState=():BookState=>({theme:'sepia',fontSize:19,progress:{},imports:[]});
export function normalizeBookState(raw:unknown):BookState{
 const r=record(raw),s=initialBookState();
 if(typeof r.theme==='string'&&Object.hasOwn(THEMES,r.theme))s.theme=r.theme as ReaderTheme;
 s.fontSize=clamp(r.fontSize,14,32,19);
 if(Array.isArray(r.imports))for(const rawBook of r.imports.slice(0,8)){
  const b=record(rawBook);
  if(typeof b.id!=='string'||!/^txt-[a-f0-9-]{36}$/.test(b.id)||typeof b.title!=='string'||!Array.isArray(b.pages)||!b.pages.length||b.pages.length>600||!b.pages.every(p=>typeof p==='string'&&p.length<=4000)||b.pages.join('').length>400000||s.imports.some(x=>x.id===b.id))continue;
  s.imports.push({id:b.id,title:b.title.slice(0,100),collection:'Importati',palette:'#4e696f',pages:b.pages});
 }
 for(const b of [...DEMO_BOOKS,...s.imports]){
  const p=record(record(r.progress)[b.id]);
  if(!Object.keys(p).length)continue;
  s.progress[b.id]={page:clamp(p.page,0,b.pages.length-1,0),marks:Array.isArray(p.marks)?[...new Set(p.marks.filter((n):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<b.pages.length))].sort((a,b)=>a-b):[]};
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
