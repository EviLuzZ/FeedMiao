import {unzipSync,strFromU8,zipSync,strToU8} from 'fflate';
import {DOMParser,type Node,type Element} from '@xmldom/xmldom';
import {splitReflowText} from './miaoBooks.ts';
export const MAX_EPUB_BYTES=20*1024*1024;
const MAX_EXTRACTED=24*1024*1024,MAX_ENTRY=4*1024*1024,MAX_TEXT=1800000;
const parser=new DOMParser({onError:(level,msg)=>{if(level!=='warning')throw new Error(msg);}});
function xml(input:string){
 if(/<!ENTITY\b|<!DOCTYPE[^>]*\b(?:SYSTEM|PUBLIC)\b/i.test(input))throw new Error('Definizioni XML esterne non supportate.');
 return parser.parseFromString(input,'application/xml');
}
function elements(node:Element|ReturnType<typeof xml>,name:string){return Array.from(node.getElementsByTagNameNS('*',name));}
function entryPath(base:string,href:string):string{
 const raw=decodeURIComponent(href.split(/[?#]/)[0]);
 if(!raw||raw.startsWith('/')||/^[a-z][a-z0-9+.-]*:|\\/i.test(raw))throw new Error('Percorso EPUB non valido.');
 const parts=base.split('/').slice(0,-1);
 for(const part of raw.split('/')){if(!part||part==='.')continue;if(part==='..'){if(!parts.length)throw new Error('Percorso EPUB non valido.');parts.pop();}else parts.push(part);}
 return parts.join('/');
}
const blocks=new Set(['p','h1','h2','h3','h4','h5','h6','li','blockquote','div','section','article','br','tr','pre','hr']);
const skip=new Set(['script','style','head','svg','math','iframe','object','form','audio','video','noscript']);
function extractText(root:Node):string{
 // Iterate without recursion and never attach an EPUB node to the real document.
 const chunks:string[]=[];let count=0;const stack:{node:Node;end?:boolean}[]=[{node:root}];
 while(stack.length){const {node,end}=stack.pop()!;if(++count>250000)throw new Error('Capitolo EPUB troppo complesso.');
  if(node.nodeType===3||node.nodeType===4){chunks.push(node.nodeValue??'');continue;}
  if(node.nodeType!==1)continue;
  const tag=((node as Element).localName??(node as Element).tagName).toLowerCase();if(skip.has(tag))continue;
  if(end){if(blocks.has(tag))chunks.push('\n\n');continue;}
  if(blocks.has(tag))chunks.push('\n\n');
  if(tag==='img'){const alt=(node as Element).getAttribute('alt');if(alt)chunks.push(' '+alt+' ');continue;}
  stack.push({node,end:true});
  for(let child=node.lastChild;child;child=child.previousSibling)stack.push({node:child});
 }
 return chunks.join('').replace(/[^\S\n]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
export function parseEpub(bytes:Uint8Array):{title:string;pages:string[]}{
 if(!bytes.length||bytes.length>MAX_EPUB_BYTES)throw new Error('EPUB troppo grande: massimo 20 MB.');
 let total=0,entries=0;
 const zip=unzipSync(bytes,{filter:f=>{
  if(++entries>8000)throw new Error('Archivio EPUB troppo complesso.');
  if(!/\.(?:xml|opf|xhtml|html|htm)$/i.test(f.name))return false;
  if(f.originalSize>MAX_ENTRY||(total+=f.originalSize)>MAX_EXTRACTED)throw new Error('Contenuti EPUB troppo grandi.');
  return true;
 }});
 function read(path:string){const data=Object.hasOwn(zip,path)?zip[path]:undefined;if(!data)throw new Error('File EPUB incompleto.');return strFromU8(data);}
 const container=xml(read('META-INF/container.xml')),opfPath=elements(container,'rootfile')[0]?.getAttribute('full-path');
 if(!opfPath)throw new Error('EPUB senza manifest.');
 const opf=xml(read(entryPath('',opfPath))),title=elements(opf,'title')[0]?.textContent?.trim()||'Ebook EPUB';
 const manifest=new Map(elements(opf,'item').map(i=>[i.getAttribute('id'),i.getAttribute('href')]));
 const spine=elements(opf,'spine')[0];if(!spine)throw new Error('EPUB senza capitoli.');
 const pages:string[]=[];let chars=0;
 for(const item of elements(spine,'itemref')){
  const href=manifest.get(item.getAttribute('idref'));if(!href)continue;
  const doc=xml(read(entryPath(opfPath,href))),body=elements(doc,'body')[0];if(!body)continue;
  const text=extractText(body);if(!text)continue;
  chars+=text.length;if(chars>MAX_TEXT)throw new Error('EPUB troppo lungo per il lettore di prova.');
  pages.push(...splitReflowText(text));if(pages.length>2500)throw new Error('Troppi segmenti EPUB.');
 }
 if(!pages.length)throw new Error('Nessun testo leggibile: EPUB protetto o a impaginazione fissa.');
 return {title:title.slice(0,100),pages};
}

export function demoEpubBytes():Uint8Array{
 const files:Record<string,Uint8Array>={
 'mimetype':strToU8('application/epub+zip'),
 'META-INF/container.xml':strToU8('<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
 'OEBPS/book.opf':strToU8('<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">miaobooks-demo-epub</dc:identifier><dc:title>Il viaggio di Miao</dc:title><dc:language>it</dc:language><meta property="dcterms:modified">2027-01-02T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/><itemref idref="c"/></spine></package>'),
 'OEBPS/nav.xhtml':strToU8('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Indice</title></head><body><nav epub:type="toc"><ol><li><a href="a.xhtml">Il porto</a></li><li><a href="b.xhtml">La foresta</a></li><li><a href="c.xhtml">La montagna</a></li></ol></nav></body></html>'),
 };
 const chapters=[
 ['a','Il porto','Miao osservava le onde mentre il sole illuminava le vele. Il vecchio marinaio gli consegnò una bussola e gli raccontò di un continente nascosto dietro le nuvole.','Con una mappa piegata nella tasca, Miao salutò il villaggio. Il viaggio sarebbe stato lungo, ma ogni giorno gli avrebbe portato una scoperta nuova.'],
 ['b','La foresta','Tra gli alberi, Miao incontrò una piccola civetta. Le foglie luccicavano di rugiada, e il sentiero si divideva in tre direzioni.','La civetta gli mostrò una pietra incisa con una stella. Miao comprese che non contava soltanto la destinazione: contava anche ciò che avrebbe imparato lungo il cammino.'],
 ['c','La montagna','Dalla cima della montagna si vedeva il mare, immenso e tranquillo. Miao aprì il suo quaderno e disegnò le regioni attraversate.','In lontananza, un nuovo arcipelago moltiplicava i colori del tramonto. Miao chiuse il quaderno: la prossima avventura lo aspettava.']
 ];
 for(const [id,title,...paragraphs] of chapters)files['OEBPS/'+id+'.xhtml']=strToU8('<html xmlns="http://www.w3.org/1999/xhtml"><head><title>'+title+'</title></head><body><h1>'+title+'</h1>'+paragraphs.map(p=>'<p>'+p+'</p>').join('')+'</body></html>');
 return zipSync(files,{level:0});
}

// Read only the manifest and the explicitly declared raster cover; never render EPUB markup or SVG.
const COVER_TYPES:Record<string,string>={'jpg':'image/jpeg','jpeg':'image/jpeg','png':'image/png','webp':'image/webp','gif':'image/gif'};
const MAX_COVER_BYTES=6*1024*1024;
export function extractEpubCover(bytes:Uint8Array):{bytes:Uint8Array;mime:string}|null{
 if(!bytes.length||bytes.length>MAX_EPUB_BYTES)return null;
 try{
  let entries=0,total=0;
  const meta=unzipSync(bytes,{filter:f=>{if(++entries>8000)throw Error('EPUB troppo complesso');if(f.name!=='META-INF/container.xml'&&!/\.opf$/i.test(f.name))return false;if(f.originalSize>MAX_ENTRY||(total+=f.originalSize)>MAX_EXTRACTED)throw Error('Manifest troppo grande');return true;}});
  const container=xml(strFromU8(meta['META-INF/container.xml'])),root=elements(container,'rootfile')[0]?.getAttribute('full-path');
  if(!root)return null;const opfPath=entryPath('',root),opf=xml(strFromU8(meta[opfPath]));
  const items=elements(opf,'item'),legacyId=elements(opf,'meta').find(m=>m.getAttribute('name')?.toLowerCase()==='cover')?.getAttribute('content');
  const cover=items.find(i=>i.getAttribute('properties')?.split(/\s+/).includes('cover-image'))??items.find(i=>!!legacyId&&i.getAttribute('id')===legacyId)??items.find(i=>/(?:^|[/_-])cover\.(?:png|jpe?g|gif|webp)$/i.test(i.getAttribute('href')||''));
  const href=cover?.getAttribute('href');if(!href)return null;
  const path=entryPath(opfPath,href),mime=COVER_TYPES[path.split('.').at(-1)?.toLowerCase()||''];if(!mime)return null;
  const image=unzipSync(bytes,{filter:f=>{if(f.name!==path)return false;if(f.originalSize>MAX_COVER_BYTES)throw Error('Copertina troppo grande');return true;}})[path];if(!image?.length)return null;
  // Do not trust a filename or OPF media type alone.
  const signature=mime==='image/jpeg'?image[0]===255&&image[1]===216&&image[2]===255:mime==='image/png'?image[0]===137&&image[1]===80&&image[2]===78&&image[3]===71:mime==='image/gif'?strFromU8(image.subarray(0,6))==='GIF87a'||strFromU8(image.subarray(0,6))==='GIF89a':strFromU8(image.subarray(0,4))==='RIFF'&&strFromU8(image.subarray(8,12))==='WEBP';
  return signature?{bytes:image,mime}:null;
 }catch{return null;}
}
