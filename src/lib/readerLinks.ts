import {isSafeHttpUrl,type ArticleBlock,type ArticleLink} from '../types/feed.ts';
export type TextSegment={text:string;href?:string};
/** Normalize whitespace while retaining each anchor's exact offsets. */
export function normalizeLinkedText(segments:readonly TextSegment[],limit=4000):{text:string;links:ArticleLink[]}{
  let text='',pendingSpace=false;const links:ArticleLink[]=[];let current:ArticleLink|undefined;
  const append=(char:string,href?:string)=>{
    if(text.length>=limit)return;
    const start=text.length;text+=char;
    if(href){
      if(current&&current.href===href&&current.end===start){current.end=text.length;current.text+=char;}
      else if(links.length<40){current={text:char,href,start,end:text.length};links.push(current);}
    }else current=undefined;
  };
  for(const segment of segments){
    const href=segment.href&&isSafeHttpUrl(segment.href)?segment.href:undefined;
    for(const char of segment.text){
      if(/\s/.test(char)){pendingSpace=true;continue;}
      if(pendingSpace&&text.length)append(' ',current?.href===href?href:undefined);
      pendingSpace=false;append(char,href);
      if(text.length>=limit)break;
    }
    if(text.length>=limit)break;
  }
  return {text,links};
}
/** Ignore ambiguous legacy link labels, invalid offsets and unsupported schemes. */
export function validatedArticleLinks(text:string,raw:unknown):ArticleLink[]{
  if(!Array.isArray(raw))return [];
  const out:ArticleLink[]=[];let cursor=0;
  for(const link of raw.slice(0,40)){
    if(!link||typeof link.text!=='string'||!link.text||typeof link.href!=='string'||!isSafeHttpUrl(link.href))continue;
    let start=link.start,end=link.end;
    if(!Number.isInteger(start)||!Number.isInteger(end)){
      start=text.indexOf(link.text,cursor);if(start<0||text.indexOf(link.text,start+1)>=0)continue;end=start+link.text.length;
    }
    if(start<cursor||end>text.length||end<=start||text.slice(start,end)!==link.text)continue;
    out.push({text:link.text,href:link.href,start,end});cursor=end;
  }
  return out;
}
/** Sanitize structured RSS content blocks before persistence or rendering. */
export function sanitizeArticleBlocks(raw:unknown,maxBlocks=160):ArticleBlock[]|undefined{
  if(!Array.isArray(raw)||raw.length===0)return undefined;
  const clean:ArticleBlock[]=[];
  for(const item of raw.slice(0,maxBlocks)){
    if(!item||typeof item!=='object')continue;
    const b=item as Record<string,unknown>;
    if(b.type==='heading'&&typeof b.text==='string'){
      const text=b.text.trim().slice(0,240);
      if(text){
        const links=validatedArticleLinks(text,b.links);
        clean.push(links.length?{type:'heading',text,links}:{type:'heading',text});
      }
    }else if(b.type==='paragraph'&&typeof b.text==='string'){
      const text=b.text.trim().slice(0,4000);
      if(text){
        const links=validatedArticleLinks(text,b.links);
        clean.push(links.length?{type:'paragraph',text,links}:{type:'paragraph',text});
      }
    }else if(b.type==='quote'&&typeof b.text==='string'){
      const text=b.text.trim().slice(0,2000);
      if(text){
        const links=validatedArticleLinks(text,b.links);
        clean.push(links.length?{type:'quote',text,links}:{type:'quote',text});
      }
    }else if(b.type==='list'&&Array.isArray(b.items)){
      const items:string[]=[];const itemLinks:ArticleLink[][]=[];let hasLinks=false;
      const rawItemLinks=Array.isArray(b.itemLinks)?b.itemLinks:[];
      for(const [idx,entry] of b.items.slice(0,40).entries()){
        if(typeof entry!=='string')continue;
        const text=entry.trim().slice(0,800);
        if(!text)continue;
        const links=validatedArticleLinks(text,rawItemLinks[idx]);
        if(links.length)hasLinks=true;
        items.push(text);itemLinks.push(links);
      }
      if(items.length)clean.push(hasLinks?{type:'list',items,itemLinks}:{type:'list',items});
    }else if(b.type==='image'&&typeof b.src==='string'&&isSafeHttpUrl(b.src)){
      const alt=typeof b.alt==='string'?b.alt.trim().slice(0,200):'';
      const caption=typeof b.caption==='string'&&b.caption.trim()?b.caption.trim().slice(0,260):undefined;
      clean.push(caption?{type:'image',src:b.src,alt,caption}:{type:'image',src:b.src,alt});
    }
  }
  return clean.length?clean:undefined;
}
