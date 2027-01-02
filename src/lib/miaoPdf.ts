import type {PDFDocumentProxy} from 'pdfjs-dist';
import {demoPdfBytes} from './miaoBooks';
export const MAX_PDF_BYTES=20*1024*1024;
function db():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
 const req=indexedDB.open('feedmiao_miaobooks_pdf_v1',1);
 req.onupgradeneeded=()=>{req.result.createObjectStore('books');};
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('Archivio PDF occupato.'));
});}
async function transact<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const conn=await db();
 try{return await new Promise<T>((resolve,reject)=>{
  const tx=conn.transaction('books',mode),req=run(tx.objectStore('books'));
  tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error??req.error??new Error('Archivio non disponibile.'));tx.onerror=()=>reject(tx.error??req.error);
 });}finally{conn.close();}
}
export const putPdf=(id:string,file:Blob)=>transact('readwrite',s=>s.put(file,id));
export const removePdf=(id:string)=>transact('readwrite',s=>s.delete(id));
export const readCachedBookCover=(id:string)=>transact<Blob|undefined>('readonly',s=>s.get('cover:'+id));
export const putCachedBookCover=(id:string,file:Blob)=>transact('readwrite',s=>s.put(file,'cover:'+id));
export const removeCachedBookCover=(id:string)=>transact('readwrite',s=>s.delete('cover:'+id));
export async function readPdf(id:string):Promise<Uint8Array>{
 if(id==='pdf-demo')return demoPdfBytes();
 const blob=await transact<Blob|undefined>('readonly',s=>s.get(id));
 if(!(blob instanceof Blob)||blob.size>MAX_PDF_BYTES)throw new Error('PDF non disponibile nella libreria locale.');
 return new Uint8Array(await blob.arrayBuffer());
}
export async function openPdf(data:Uint8Array):Promise<{doc:PDFDocumentProxy;close:()=>Promise<void>}>{
 const engine=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const worker=await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
 engine.GlobalWorkerOptions.workerSrc=worker.default;
 const task=engine.getDocument({data, enableXfa:false, useSystemFonts:true, useWasm:false,maxImageSize:16000000});
 try{const doc=await task.promise;return {doc,close:()=>task.destroy()};}
 catch(e){await task.destroy().catch(()=>{});throw e;}
}
