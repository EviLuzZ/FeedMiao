// Anonymous import diagnostics. Never persist filenames, paths, document IDs or parser messages.
export const BOOK_IMPORT_MAX_BYTES=20*1024*1024;
export const bookFailureReasons=['unsupported','empty','size_limit','library_limit','pdf_page_limit','pdf_password','pdf_invalid','epub_limit','epub_unreadable','epub_invalid','text_invalid','file_read','storage','folder_access','unknown'] as const;
export type BookFailureReason=typeof bookFailureReasons[number];
export class BookImportError extends Error {
 readonly reason:BookFailureReason;
 constructor(reason:BookFailureReason){super(reason);this.name='BookImportError';this.reason=reason;}
}
export function bookFileIssue(name:string,size:number):BookFailureReason|undefined {
 const ext=name.match(/\.(pdf|epub|txt)$/i)?.[1]?.toLowerCase();
 if(!ext)return 'unsupported';
 if(size===0)return 'empty';
 if(size>(ext==='txt'?400000:BOOK_IMPORT_MAX_BYTES))return 'size_limit';
}
export function bookFailure(error:unknown,stage:'pdf'|'epub'|'read'|'storage'|'other'='other'):BookFailureReason {
 if(error instanceof BookImportError)return error.reason;
 const e=error as {name?:unknown;message?:unknown}|null;
 const message=typeof e?.message==='string'?e.message:'';
 if(stage==='pdf')return e?.name==='PasswordException'?'pdf_password':'pdf_invalid';
 if(stage==='epub'){
  if(/^(EPUB troppo grande: massimo 20 MB\.|Archivio EPUB troppo complesso\.|Contenuti EPUB troppo grandi\.|Capitolo EPUB troppo complesso\.|EPUB troppo lungo per il lettore di prova\.|Troppi segmenti EPUB\.)$/.test(message))return 'epub_limit';
  return message==='Nessun testo leggibile: EPUB protetto o a impaginazione fissa.'?'epub_unreadable':'epub_invalid';
 }
 if(stage==='read')return message==='File vuoto'?'empty':message==='File troppo grande'?'size_limit':'file_read';
 if(stage==='storage')return 'storage';
 return 'unknown';
}
export type BookImportSummary={added:number;skipped:number;deferred:number;truncated:boolean;failures:Partial<Record<BookFailureReason,number>>};
export const newBookImportSummary=():BookImportSummary=>({added:0,skipped:0,deferred:0,truncated:false,failures:{}});
export function countBookFailure(summary:BookImportSummary,reason:BookFailureReason){summary.failures[reason]=(summary.failures[reason]??0)+1;}
export function bookImportMessage(summary:BookImportSummary):string {
 const failed=Object.values(summary.failures).reduce((a,b)=>a+b,0);
 return summary.added+' importati · '+summary.skipped+' già presenti'+(failed?' · '+failed+' non importati':'')+(summary.deferred?' · '+summary.deferred+' in attesa (limite biblioteca)':'')+(summary.truncated?' · scansione parziale':'');
}
export type BookScanMode='automatic'|'refresh'|'initial';
export const showFolderSummary=(mode:BookScanMode)=>mode==='initial';
const diagnosticKey='feedmiao_miaobooks_import_diagnostics_v1';
type DiagnosticSlot='folder'|'files';
type BookImportDiagnostics=Partial<Record<DiagnosticSlot,BookImportSummary>>;
let latest:BookImportDiagnostics={};
function safeCount(value:unknown){return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?Math.min(value,1000000):0;}
function normalizeSummary(value:unknown):BookImportSummary|undefined{
 if(!value||typeof value!=='object')return undefined;
 const s=value as Partial<BookImportSummary>,failures:BookImportSummary['failures']={};
 for(const reason of bookFailureReasons){const n=safeCount(s.failures?.[reason]);if(n)failures[reason]=n;}
 return {added:safeCount(s.added),skipped:safeCount(s.skipped),deferred:safeCount(s.deferred),truncated:s.truncated===true,failures};
}
export function getBookImportDiagnostics(storage?:Pick<Storage,'getItem'>):BookImportDiagnostics{
 let raw:BookImportDiagnostics={};
 try{raw=JSON.parse((storage??globalThis.localStorage).getItem(diagnosticKey)||'{}')??{};}catch{}
 const out:BookImportDiagnostics={};
 for(const slot of ['folder','files'] as const){const s=normalizeSummary(latest[slot]??raw[slot]);if(s)out[slot]=s;}
 return out;
}
export function recordBookImportDiagnostics(slot:DiagnosticSlot,summary:BookImportSummary,storage?:Pick<Storage,'getItem'|'setItem'>){
 latest={...getBookImportDiagnostics(storage),[slot]:normalizeSummary(summary)};
 try{(storage??globalThis.localStorage).setItem(diagnosticKey,JSON.stringify(latest));}catch{/* in-memory fallback */}
}
