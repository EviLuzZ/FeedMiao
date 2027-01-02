import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bookFailure,BookImportError,bookFileIssue,bookImportMessage,newBookImportSummary,countBookFailure,showFolderSummary,recordBookImportDiagnostics,getBookImportDiagnostics} from '../src/lib/miaoBookImport.ts';

test('folder summary appears only when a new folder is intentionally linked',()=>{
 assert.equal(showFolderSummary('initial'),true);
 assert.equal(showFolderSummary('refresh'),false);
 assert.equal(showFolderSummary('automatic'),false);
 const s=newBookImportSummary();s.added=4;s.skipped=2;s.deferred=1;s.truncated=true;
 countBookFailure(s,'pdf_password');countBookFailure(s,'epub_invalid');
 assert.equal(bookImportMessage(s),'4 importati · 2 già presenti · 2 non importati · 1 in attesa (limite biblioteca) · scansione parziale');
});
test('preflight rejects oversized, empty and unsupported files without reading the data',()=>{
 assert.equal(bookFileIssue('a.pdf',20*1024*1024+1),'size_limit');
 assert.equal(bookFileIssue('A.EPUB',0),'empty');
 assert.equal(bookFileIssue('a.txt',400001),'size_limit');
 assert.equal(bookFileIssue('a.doc',12),'unsupported');
 assert.equal(bookFileIssue('a.pdf',-1),undefined);
 assert.equal(bookFileIssue('a.txt',400000),undefined);
});
test('failure stages distinguish password, page limits, unreadable EPUB, read and storage failures',()=>{
 assert.equal(bookFailure({name:'PasswordException'},'pdf'),'pdf_password');
 assert.equal(bookFailure(new BookImportError('pdf_page_limit'),'pdf'),'pdf_page_limit');
 assert.equal(bookFailure(new Error('Nessun testo leggibile: EPUB protetto o a impaginazione fissa.'),'epub'),'epub_unreadable');
 assert.equal(bookFailure(new Error('Troppi segmenti EPUB.'),'epub'),'epub_limit');
 assert.equal(bookFailure(new Error('a secret filename'),'epub'),'epub_invalid');
 assert.equal(bookFailure(new Error('File troppo grande'),'read'),'size_limit');
 assert.equal(bookFailure(new Error('File vuoto'),'read'),'empty');
 assert.equal(bookFailure(new Error('provider failed'),'read'),'file_read');
 assert.equal(bookFailure(new Error('quota'),'storage'),'storage');
});
test('diagnostic reports contain only anonymous counts, even with unexpected properties',()=>{
 const cache=new Map();const storage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v)};
 const summary=newBookImportSummary();summary.added=2;countBookFailure(summary,'pdf_invalid');
 summary.filename='private.pdf';summary.failures.secret='private path';
 recordBookImportDiagnostics('folder',summary,storage);
 const report=getBookImportDiagnostics(storage);
 assert.deepEqual(report.folder,{added:2,skipped:0,deferred:0,truncated:false,failures:{pdf_invalid:1}});
 assert.doesNotMatch(JSON.stringify([...cache.values()]),/private|secret/);
 const files=newBookImportSummary();countBookFailure(files,'storage');recordBookImportDiagnostics('files',files,storage);
 assert.equal(getBookImportDiagnostics(storage).folder.failures.pdf_invalid,1);
});
test('library renders a 48px action and temporary notice; automatic scans do not surface a summary',()=>{
 const library=readFileSync('src/components/MiaoBooksLibrary.tsx','utf8');
 const preview=readFileSync('src/components/MiaoBooksPreview.tsx','utf8');
 const native=readFileSync('android/app/src/main/java/app/sfoglia/rss/FeedMiaoServicesPlugin.java','utf8');
 assert.match(library,/aria-label="Importa libro o rivista"[^\n]*w-12 h-12/);
 assert.match(library,/notice&&!importing/);
 assert.match(preview,/setTimeout\(\(\)=>setNotice\(''\),6500\)/);
 assert.match(preview,/if\(showFolderSummary\(mode\)\)setNotice/);
 assert.match(preview,/picked.changed===false\?'refresh':'initial'/);
 assert.doesNotMatch(preview,/notice&&<p role="status" className="p-2 text-sm text-red/);
 assert.doesNotMatch(native,/if\(size>BOOK_MAX\|\|size==0\)continue/);
});

test('book import diagnostics are accessible locally without expanding the cloud whitelist',()=>{
 const view=readFileSync('src/components/DiagnosticsView.tsx','utf8');
 const report=readFileSync('src/lib/diagnostics.ts','utf8');
 assert.match(view,/getBookImportDiagnostics\(\)/);
 assert.match(view,/MiaoBooks · ultima importazione/);
 assert.doesNotMatch(report,/miaoBooksImport/);
});
