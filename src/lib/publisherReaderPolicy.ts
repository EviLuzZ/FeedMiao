import type {Article} from '../types/feed.ts';
// Maintainer-reviewed grants only. An RSS feed or public page alone is not a grant.
// Exact feed URL, publisher approval or compatible licence evidence, and expiry.
export type ReaderGrant={feedUrl:string;evidence:string;expires?:string};
export const READER_GRANTS:readonly ReaderGrant[]=[];
export function canReadPublisherText(article:Article,grants:readonly ReaderGrant[]=READER_GRANTS,now=new Date()):boolean{
 let feed:string;try{const u=new URL(article.sourceUrl);if(u.protocol!=='https:')return false;feed=u.href;}catch{return false;}
 return grants.some(g=>{try{return !!g.evidence.trim()&&new URL(g.feedUrl).href===feed&&(!g.expires||Date.parse(g.expires)>now.getTime());}catch{return false;}});
}
export function publisherReaderArticle(article:Article):Article{
 if(canReadPublisherText(article))return article;
 return {...article,paragraphs:[],blocks:[],excerpt:'',imageUrl:'',readMinutes:1};
}
