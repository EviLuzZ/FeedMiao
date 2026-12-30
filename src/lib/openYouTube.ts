import {nativeServices} from './nativeServices.ts';
export function safeYouTubeUrl(raw:string):string|null {
  try{
    const url=new URL(raw);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port)return null;
    if(!['youtube.com','www.youtube.com','m.youtube.com','youtu.be','music.youtube.com'].includes(url.hostname.toLowerCase()))return null;
    url.protocol='https:';
    return url.href;
  }catch{return null;}
}
/** Returns true only when Android takes responsibility. Standard anchors still work on web. */
export function openYouTubeNative(raw:string):boolean{
  const url=safeYouTubeUrl(raw),plugin=nativeServices();
  if(!url||!plugin)return false;
  void plugin.openYouTube({url}).catch(()=>{window.alert('Impossibile aprire YouTube. Verifica che ci sia un browser disponibile.');});
  return true;
}
export function installYouTubeLinkHandler():()=>void{
  const handler=(event:MouseEvent)=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const link=(event.target instanceof Element)?event.target.closest('a[href]'):null;
    if(link instanceof HTMLAnchorElement&&openYouTubeNative(link.href))event.preventDefault();
  };
  document.addEventListener('click',handler,true);
  return()=>document.removeEventListener('click',handler,true);
}
