/** Skip only a repeated lead image, preserving distinct body images and captions. */
function imageKey(value:string):string {
  try {
    const url=new URL(value);
    url.hash='';
    for(const key of ['w','width','h','height','quality','q','resize','fit','format','fm'])url.searchParams.delete(key);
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
