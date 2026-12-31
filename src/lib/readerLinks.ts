import {isSafeHttpUrl,type ArticleLink} from '../types/feed.ts';
export type TextSegment={text:string;href?:string};
/** Normalize whitespace while retaining each anchor's exact offsets. */
export function normalizeLinkedText(segments:readonly TextSegment[],limit=2000):{text:string;links:ArticleLink[]}{
  let text='',pendingSpace=false;const links:ArticleLink[]=[];let current:ArticleLink|undefined;
  const append=(char:string,href?:string)=>{
    if(text.length>=limit)return;
    const start=text.length;text+=char;
    if(href){
      if(current&&current.href===href&&current.end===start){current.end=text.length;current.text+=char;}
      else if(links.length<30){current={text:char,href,start,end:text.length};links.push(current);}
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
  for(const link of raw.slice(0,30)){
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
