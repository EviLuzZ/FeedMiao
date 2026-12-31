/** Skip only a repeated lead image, preserving distinct body images and captions. */
export function imageKey(value:string):string {
  try {
    const url=new URL(value);
    url.hash='';
    url.pathname=url.pathname.replace(/[-_]\d{2,5}x\d{2,5}(?=\.[a-z]+$)/i,'').replace(/\/(?:resize|width|w)\/\d{2,5}\//gi,'/');
    for(const key of ['w','width','h','height','quality','q','resize','fit','format','fm','auto','dpr','crop','size','imwidth','imheight','wid','hei','output','resizeWidth','resizeHeight'])url.searchParams.delete(key);
    url.searchParams.sort();
    return url.href;
  } catch {return value.trim();}
}
type LeadBlock={type:string;src?:string};
export function duplicatedLeadImageIndex(blocks:readonly LeadBlock[],hero:string):number {
  if(!hero)return -1;
  const index=blocks.findIndex(block=>block.type!=='heading');
  const first=blocks[index];
  return first?.type==='image'&&first.src&&imageKey(first.src)===imageKey(hero)?index:-1;
}

/** Deduplicate all repeated image variants while keeping original positions/captions. */
export function duplicatedReaderImageIndexes(blocks:readonly LeadBlock[],hero:string):Set<number>{
  const seen=new Set<string>();if(hero)seen.add(imageKey(hero));
  const duplicates=new Set<number>();
  blocks.forEach((block,index)=>{if(block.type!=='image'||!block.src)return;const key=imageKey(block.src);if(seen.has(key))duplicates.add(index);else seen.add(key);});
  return duplicates;
}

export function loadedImageFingerprint(image:HTMLImageElement):Uint8ClampedArray|null{
  try {
    const canvas=document.createElement('canvas');canvas.width=24;canvas.height=24;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return null;
    ctx.drawImage(image,0,0,24,24);
    return ctx.getImageData(0,0,24,24).data;
  }catch{return null;}
}
export function nearlyIdenticalImages(a:Uint8ClampedArray,b:Uint8ClampedArray):boolean{
  if(a.length!==b.length||a.length===0)return false;
  let error=0,large=0,n=0;
  for(let i=0;i<a.length;i++){if(i%4===3)continue;const d=Math.abs(a[i]-b[i]);error+=d;n++;if(d>35)large++;}
  return error/n<9&&large/n<0.035;
}
