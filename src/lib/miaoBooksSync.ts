import {DEMO_BOOKS,progressFor,bookStatus,type BookState,type BookReadingStatus,type ReaderTheme,type ReadingMode} from './miaoBooks.ts';
type Meta={page:number;marks:number[];status:BookReadingStatus;title?:string;collection?:string};
type Prefs={theme:ReaderTheme;fontSize:number;mode:ReadingMode;pdfLayout:'text'|'original'};
export type BooksCloud={books:Record<string,Meta>;prefs?:Prefs};
export type BooksPatch={id?:string;seed?:Meta;page?:number;status?:BookReadingStatus;add?:number[];remove?:number[];title?:string;collection?:string;prefs?:Prefs};
const safeId=(id:string)=>DEMO_BOOKS.some(b=>b.id===id)||/^(pdf|epub|txt)-[a-f0-9-]{36}$/.test(id);
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
const integer=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<2500;
const status=(v:unknown):v is BookReadingStatus=>v==='unread'||v==='reading'||v==='read';
const text=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):undefined;
const marks=(v:unknown):number[]=>Array.isArray(v)?[...new Set(v.filter(integer) as number[])].sort((a,b)=>a-b).slice(0,2500):[];
function prefs(v:unknown):Prefs|undefined{const x=obj(v);if(!['paper','sepia','sage','night'].includes(String(x.theme))||typeof x.fontSize!=='number'||!Number.isInteger(x.fontSize)||x.fontSize<14||x.fontSize>32||!['page','scroll'].includes(String(x.mode))||!['text','original'].includes(String(x.pdfLayout)))return undefined;return {theme:x.theme as ReaderTheme,fontSize:x.fontSize,mode:x.mode as ReadingMode,pdfLayout:x.pdfLayout as Prefs['pdfLayout']};}
function meta(v:unknown):Meta|undefined{const x=obj(v);if(!integer(x.page)||!status(x.status))return undefined;return {page:x.page as number,marks:marks(x.marks),status:x.status,...(typeof x.title==='string'?{title:text(x.title,100)}:{}),...(typeof x.collection==='string'?{collection:text(x.collection,60)}:{})};}
export function normalizeBooksCloud(raw:unknown):BooksCloud{const x=obj(raw),books:Record<string,Meta>={};for(const [id,value] of Object.entries(obj(x.books)).slice(0,160)){const m=meta(value);if(safeId(id)&&m)books[id]=m;}const p=prefs(x.prefs);return {books,...(p?{prefs:p}:{})};}
export function normalizeBooksPatches(raw:unknown):BooksPatch[]{
 if(!Array.isArray(raw))return [];const out:BooksPatch[]=[];
 for(const rawPatch of raw.slice(0,1200)){const p=obj(rawPatch);const pref=prefs(p.prefs);if(pref){out.push({prefs:pref});continue;}if(typeof p.id!=='string'||!safeId(p.id))continue;
 const seed=meta(p.seed);out.push({id:p.id,...(seed?{seed}:{}),...(integer(p.page)?{page:p.page as number}:{}),...(status(p.status)?{status:p.status}:{}),...(Array.isArray(p.add)?{add:marks(p.add)}:{}),...(Array.isArray(p.remove)?{remove:marks(p.remove)}:{}),...(typeof p.title==='string'?{title:text(p.title,100)}:{}),...(typeof p.collection==='string'?{collection:text(p.collection,60)}:{})});}
 return out;
}
export function mergeBooksPatches(remote:BooksCloud,patches:readonly BooksPatch[]):BooksCloud{
 const result=normalizeBooksCloud(remote);
 for(const p of patches){if(p.prefs){result.prefs=p.prefs;continue;}if(!p.id||!safeId(p.id))continue;const old=result.books[p.id];if(!old&&Object.keys(result.books).length>=160)continue;
  const next=old??p.seed??{page:0,marks:[],status:'unread'};
  result.books[p.id]={...next,...(p.page!==undefined?{page:p.page}:{}),...(p.status?{status:p.status}:{}),...(p.title!==undefined?{title:p.title}:{}),...(p.collection!==undefined?{collection:p.collection}:{}),marks:[...new Set([...next.marks,...(p.add??[])])].filter(m=>!p.remove?.includes(m)).sort((a,b)=>a-b)};
 }
 return normalizeBooksCloud(result);
}
const bookPrefs=(s:BookState):Prefs=>({theme:s.theme,fontSize:s.fontSize,mode:s.mode,pdfLayout:s.pdfLayout});
export function seedBooks(s:BookState):BooksPatch[]{return [...DEMO_BOOKS,...s.imports].filter(b=>s.progress[b.id]||s.imports.some(x=>x.id===b.id)).map(b=>({id:b.id,seed:{...progressFor(s,b),status:bookStatus(s,b),...(s.imports.some(x=>x.id===b.id)?{title:b.title,collection:b.collection}:{})}}));}
export function diffBooks(before:BookState,after:BookState):BooksPatch[]{
 const out:BooksPatch[]=[];if(JSON.stringify(bookPrefs(before))!==JSON.stringify(bookPrefs(after)))out.push({prefs:bookPrefs(after)});
 for(const b of [...DEMO_BOOKS,...after.imports]){
  const old=[...DEMO_BOOKS,...before.imports].find(x=>x.id===b.id),a=progressFor(before,b),z=progressFor(after,b);
  if(!old){out.push({id:b.id,seed:{...z,status:bookStatus(after,b),title:b.title,collection:b.collection}});continue;}
  const add=z.marks.filter(m=>!a.marks.includes(m)),remove=a.marks.filter(m=>!z.marks.includes(m));
  const p:BooksPatch={id:b.id,...(a.page!==z.page?{page:z.page}:{}),...(bookStatus(before,b)!==bookStatus(after,b)?{status:bookStatus(after,b)}:{}),...(add.length?{add}:{}),...(remove.length?{remove}:{}),...(old.title!==b.title?{title:b.title}:{}),...(old.collection!==b.collection?{collection:b.collection}:{})};
  if(Object.keys(p).length>1)out.push(p);
 }
 return out;
}
export function applyBooksCloud(local:BookState,cloud:BooksCloud):BookState{
 const next={...local,...cloud.prefs,progress:{...local.progress},imports:local.imports.map(b=>{const m=cloud.books[b.id];return m?{...b,title:m.title??b.title,collection:m.collection??b.collection}:b;})};
 for(const b of [...DEMO_BOOKS,...next.imports]){const m=cloud.books[b.id];if(m)next.progress[b.id]={page:Math.min(b.pages.length-1,m.page),marks:m.marks.filter(n=>n<b.pages.length),status:m.status};}
 return next;
}
